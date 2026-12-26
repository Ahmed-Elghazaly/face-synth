/**
 * Draws the face as glowing outlines, the camera image (optionally) behind
 * it, and a ring around the head made from the synth's own output waveform.
 */

import type { FaceSample, Point } from '../face/types';
import { fitFrame, risingZeroCrossing, type Fit } from './fit';

export interface FaceViewState {
  readonly sample: FaceSample;
  readonly video: HTMLVideoElement | null;
  readonly showVideo: boolean;
  readonly waveform: Float32Array;
  /** Current pitch colour, degrees. */
  readonly hue: number;
  /** Current voice level 0..1 (lights the mouth). */
  readonly level: number;
  /** Calibration progress 0..1, or null when not calibrating. */
  readonly calibration: number | null;
  readonly reducedMotion: boolean;
}

export class FaceView {
  private readonly ctx: CanvasRenderingContext2D;
  private dpr = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
  }

  private resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(this.canvas.clientWidth * this.dpr);
    const h = Math.round(this.canvas.clientHeight * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  draw(state: FaceViewState): void {
    this.resize();
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const video = state.video;
    const fit = video ? fitFrame(W, H, state.sample.frameAspect, 'cover') : squareFit(W, H);

    if (video && state.showVideo) {
      ctx.save();
      ctx.globalAlpha = 0.42;
      // Mirror, so moving your head left moves it left on screen.
      ctx.translate(fit.x + fit.width, fit.y);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, fit.width, fit.height);
      ctx.restore();
      // Tint toward the theme so the outlines stay readable.
      ctx.fillStyle = 'rgba(8, 6, 20, 0.35)';
      ctx.fillRect(0, 0, W, H);
    }

    const contours = state.sample.contours;
    if (!contours) return;
    const map = (p: Point) => ({ x: fit.x + p.x * fit.width, y: fit.y + p.y * fit.height });
    const oval = contours.oval.map(map);
    const centre = centroid(oval);
    const radius = Math.max(20, maxDistance(oval, centre));
    const lw = Math.max(1.5, radius / 90);

    this.drawHalo(centre, radius, state, lw);
    if (state.calibration !== null) this.drawCalibration(centre, radius, state.calibration, lw);

    const glow = state.sample.present ? 1 : 0.35;
    ctx.globalAlpha = glow;
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (const p of contours.mesh) {
      const q = map(p);
      ctx.fillRect(q.x - lw * 0.4, q.y - lw * 0.4, lw * 0.8, lw * 0.8);
    }

    const hue = state.hue;
    const line = (pts: Point[], color: string, width: number, closed = true) => {
      if (pts.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(pts[0]!.x, pts[0]!.y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
      if (closed) ctx.closePath();
      // Two passes fake a neon glow far more cheaply than shadowBlur.
      ctx.strokeStyle = color;
      ctx.globalAlpha = glow * 0.18;
      ctx.lineWidth = width * 4.5;
      ctx.stroke();
      ctx.globalAlpha = glow;
      ctx.lineWidth = width;
      ctx.stroke();
    };

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    line(oval, `hsl(${hue} 90% 66%)`, lw * 1.2);
    for (const part of ['leftBrow', 'rightBrow'] as const)
      line(contours[part].map(map), `hsl(${hue + 40} 95% 75%)`, lw);
    for (const part of ['leftEye', 'rightEye'] as const) line(contours[part].map(map), 'hsl(0 0% 96%)', lw * 0.9);

    // The mouth glows with the voice: its inside fills with light as you sing.
    const inner = contours.lipsInner.map(map);
    if (inner.length > 2 && state.level > 0.01) {
      ctx.beginPath();
      ctx.moveTo(inner[0]!.x, inner[0]!.y);
      for (const p of inner) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.globalAlpha = glow * Math.min(1, state.level * 1.4);
      ctx.fillStyle = `hsl(${hue} 100% 70%)`;
      ctx.fill();
    }
    line(contours.lipsOuter.map(map), `hsl(${hue - 30} 95% 72%)`, lw * 1.1);
    line(inner, `hsl(${hue - 30} 95% 80%)`, lw * 0.7);

    ctx.globalAlpha = glow;
    ctx.fillStyle = 'hsl(0 0% 100%)';
    for (const p of contours.irises) {
      const q = map(p);
      ctx.beginPath();
      ctx.arc(q.x, q.y, lw * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /**
   * A ring around the head drawn from the output waveform. The trace starts
   * at a rising zero crossing, like an oscilloscope's trigger, so a steady
   * note draws a steady shape instead of a shimmer.
   */
  private drawHalo(c: { x: number; y: number }, radius: number, s: FaceViewState, lw: number): void {
    const { ctx } = this;
    const data = s.waveform;
    const span = Math.floor(data.length / 2);
    const start = risingZeroCrossing(data, span);
    const r = radius * 1.3;
    const amp = radius * (s.reducedMotion ? 0.05 : 0.14);
    const n = 240;
    const points: { x: number; y: number }[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      // Fade the trace out at the seam so the ring closes smoothly.
      const edge = Math.min(1, Math.min(i, n - i) / 12);
      const v = (data[start + Math.floor((i / n) * span)] ?? 0) * edge;
      const rr = r + v * amp;
      points.push({ x: c.x + Math.cos(a) * rr, y: c.y + Math.sin(a) * rr });
    }
    ctx.beginPath();
    points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    const alpha = 0.18 + Math.min(0.82, s.level * 1.6);
    ctx.strokeStyle = `hsl(${s.hue} 95% 62%)`;
    ctx.globalAlpha = alpha * 0.2;
    ctx.lineWidth = lw * 5;
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private drawCalibration(c: { x: number; y: number }, radius: number, progress: number, lw: number): void {
    const { ctx } = this;
    const r = radius * 1.5;
    ctx.lineWidth = lw * 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'hsl(160 90% 65%)';
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    ctx.stroke();
  }
}

function squareFit(W: number, H: number): Fit {
  const size = Math.min(W, H) * 1.05;
  return { x: (W - size) / 2, y: (H - size) / 2, width: size, height: size };
}

function centroid(pts: { x: number; y: number }[]): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p.x;
    y += p.y;
  }
  return { x: x / (pts.length || 1), y: y / (pts.length || 1) };
}

function maxDistance(pts: { x: number; y: number }[], c: { x: number; y: number }): number {
  let d = 0;
  for (const p of pts) d = Math.max(d, Math.hypot(p.x - c.x, p.y - c.y));
  return d;
}
