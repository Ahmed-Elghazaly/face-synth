/**
 * A scrolling piano roll of what you just played. One row per pitch lane
 * (the same lanes your head tilt moves through), with the scale's note names
 * down the side, and a trail whose thickness is the volume.
 */

import { formatNote } from '../music/notes';
import { laneOf } from '../music/quantize';
import { hueForMidi } from './fit';

export interface RollPoint {
  readonly t: number;
  readonly midi: number;
  readonly level: number;
}

/** Seconds of history shown across the width. */
export const ROLL_SECONDS = 6;

export class PitchRoll {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly history: RollPoint[] = [];

  constructor(readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
  }

  push(point: RollPoint): void {
    this.history.push(point);
    while (this.history.length > 0 && point.t - this.history[0]!.t > ROLL_SECONDS + 0.5) this.history.shift();
  }

  clear(): void {
    this.history.length = 0;
  }

  draw(nowSec: number, notes: readonly number[], currentIndex: number): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(this.canvas.clientWidth * dpr);
    const h = Math.round(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (notes.length < 2 || w === 0 || h === 0) return;

    const labelW = 46 * dpr;
    const pad = 6 * dpr;
    const lanes = notes.length;
    const laneH = (h - pad * 2) / lanes;
    const yForLane = (lane: number) => h - pad - (lane + 0.5) * laneH;

    ctx.font = `${Math.max(9, Math.min(12, laneH / dpr - 2)) * dpr}px "Space Grotesk Variable", system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    for (let i = 0; i < lanes; i++) {
      const y = yForLane(i);
      const isRoot = Math.abs(((notes[i]! - notes[0]!) % 12) + 12) % 12 < 0.01;
      ctx.fillStyle =
        i === currentIndex ? 'rgba(255,255,255,0.10)' : isRoot ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.02)';
      ctx.fillRect(labelW, y - laneH / 2 + 0.5, w - labelW, laneH - 1);
      ctx.fillStyle = i === currentIndex ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.45)';
      if (laneH >= 9 * dpr || isRoot) ctx.fillText(formatNote(notes[i]!).replace(/ .*/, ''), pad, y);
    }

    const xFor = (t: number) => labelW + (1 - (nowSec - t) / ROLL_SECONDS) * (w - labelW);
    ctx.lineCap = 'round';
    for (let i = 1; i < this.history.length; i++) {
      const a = this.history[i - 1]!;
      const b = this.history[i]!;
      if (b.level < 0.02 && a.level < 0.02) continue;
      const xa = xFor(a.t);
      if (xa < labelW) continue;
      ctx.strokeStyle = `hsl(${hueForMidi(b.midi)} 95% 65%)`;
      ctx.globalAlpha = 0.35 + 0.65 * Math.min(1, b.level * 1.5);
      ctx.lineWidth = Math.max(1.5 * dpr, b.level * laneH * 0.9);
      ctx.beginPath();
      ctx.moveTo(xa, yForLane(laneOf(a.midi, notes)));
      ctx.lineTo(xFor(b.t), yForLane(laneOf(b.midi, notes)));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}
