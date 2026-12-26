/**
 * Play without a camera: drive a drawn face with the pointer or keyboard.
 *
 * Pointer: press and hold to sing; left-right tilts the head (pitch),
 * up-down raises the brows (brightness).
 * Keyboard: hold Space to sing, ← → step between notes, ↑ ↓ brows,
 * E smile ("ee"), O pucker ("oo"), F frown, Q / P wink left / right, N nod.
 *
 * Inputs set targets; {@link read} eases the face toward them so the puppet
 * moves (and sounds) like a face, not a switchboard. No DOM access here: the
 * app forwards events, which keeps this testable.
 */

import { drawnFace } from './contours';
import { neutralFeatures, type FaceFeatures, type FaceSample, type FaceSource } from './types';

/** Keys the puppet responds to (lower-case `KeyboardEvent.key`, plus ' ' for Space). */
export const PUPPET_KEYS = [' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'e', 'o', 'f', 'q', 'p', 'n'];

/** Ease rates per second: how quickly each part follows its target. */
const RATE = { fast: 22, medium: 12, slow: 7 } as const;

export class PuppetFace implements FaceSource {
  readonly kind = 'puppet';
  private readonly target: FaceFeatures = neutralFeatures();
  private readonly face: FaceFeatures = neutralFeatures();
  private readonly held = new Set<string>();
  private pointerDown = false;
  private winkUntil: { left: number; right: number } = { left: 0, right: 0 };
  private nodUntil = 0;
  private lastMs: number | null = null;
  private lanes: number;

  constructor(lanes = 11) {
    this.lanes = lanes;
  }

  setLanes(lanes: number): void {
    this.lanes = Math.max(2, lanes);
  }

  /** Pointer position over the face view, each 0..1 (y down). */
  pointer(x: number, y: number, down: boolean): void {
    this.pointerDown = down;
    if (!down) return;
    this.target.headTilt = clamp(x * 2 - 1, -1, 1);
    this.target.browRaise = clamp(1 - y * 1.6, 0, 1);
  }

  /** Forward a key press or release. Returns true if the puppet used the key. */
  key(key: string, down: boolean, nowMs: number): boolean {
    const k = key.toLowerCase();
    if (!PUPPET_KEYS.includes(k)) return false;
    if (down) this.held.add(k);
    else this.held.delete(k);
    if (!down) return true;
    const step = 2 / (this.lanes - 1);
    switch (k) {
      case 'arrowleft':
        this.target.headTilt = snapToLane(this.target.headTilt - step, this.lanes);
        break;
      case 'arrowright':
        this.target.headTilt = snapToLane(this.target.headTilt + step, this.lanes);
        break;
      case 'arrowup':
        this.target.browRaise = clamp(this.target.browRaise + 0.25, 0, 1);
        break;
      case 'arrowdown':
        this.target.browRaise = clamp(this.target.browRaise - 0.25, 0, 1);
        break;
      case 'q':
        this.winkUntil.left = nowMs + 260;
        break;
      case 'p':
        this.winkUntil.right = nowMs + 260;
        break;
      case 'n':
        this.nodUntil = nowMs + 200;
        break;
    }
    return true;
  }

  read(nowMs: number): FaceSample {
    const dt = this.lastMs === null ? 0 : Math.min(0.1, (nowMs - this.lastMs) / 1000);
    this.lastMs = nowMs;

    const singing = this.pointerDown || this.held.has(' ');
    this.target.mouthOpen = singing ? 0.8 : 0;
    this.target.smile = this.held.has('e') ? 0.95 : 0.05;
    this.target.pucker = this.held.has('o') ? 0.9 : 0;
    this.target.browFurrow = this.held.has('f') ? 0.9 : 0;
    this.target.blinkLeft = nowMs < this.winkUntil.left ? 0.95 : 0;
    this.target.blinkRight = nowMs < this.winkUntil.right ? 0.95 : 0;
    // A nod is a quick dip, then back up.
    this.target.headNod = nowMs < this.nodUntil ? -0.7 : 0;

    const ease = (name: keyof FaceFeatures, rate: number) => {
      const k = 1 - Math.exp(-rate * dt);
      this.face[name] += (this.target[name] - this.face[name]) * (dt === 0 ? 1 : k);
    };
    ease('mouthOpen', RATE.fast);
    ease('blinkLeft', RATE.fast * 2);
    ease('blinkRight', RATE.fast * 2);
    ease('headNod', RATE.fast * 2);
    ease('headTilt', RATE.medium);
    ease('smile', RATE.medium);
    ease('pucker', RATE.medium);
    ease('browFurrow', RATE.medium);
    ease('browRaise', RATE.slow);
    ease('headTurn', RATE.slow);

    const features = { ...this.face };
    return { present: true, features, contours: drawnFace(features), frameAspect: 1 };
  }

  dispose(): void {
    this.held.clear();
    this.pointerDown = false;
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Snap a tilt (-1..1) to the centre of the nearest pitch lane. */
export function snapToLane(tilt: number, lanes: number): number {
  const index = Math.round(((clamp(tilt, -1, 1) + 1) / 2) * (lanes - 1));
  return (index / (lanes - 1)) * 2 - 1;
}
