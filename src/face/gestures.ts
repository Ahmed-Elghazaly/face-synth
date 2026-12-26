/**
 * Discrete gestures on top of the continuous features:
 *
 * - **Wink** (one eye shut, the other open, for a moment): left wink drops an
 *   octave, right wink climbs one. Ordinary blinks close both eyes and are ignored.
 * - **Nod** (a quick downward dip of the chin): fires a drum hit, so you can
 *   keep time with your head.
 *
 * Both are small state machines fed one frame at a time, so they're easy to
 * test with synthetic timelines.
 */

import type { FaceFeatures } from './types';

export type GestureEvent = 'wink-left' | 'wink-right' | 'nod';

export const WINK = {
  /** The winking eye must be at least this closed... */
  closed: 0.55,
  /** ...while the other eye stays below this. */
  open: 0.3,
  /** Shorter closures are twitches. */
  minMs: 120,
  /** Longer closures are deliberate eye-shutting, not a wink. */
  maxMs: 1000,
  /** Ignore further winks for this long. */
  cooldownMs: 350,
} as const;

export const NOD = {
  /** Head-nod value (-1..1, down is negative) the dip must reach. */
  depth: -0.3,
  /** Speed (units per second) the dip must exceed on the way down. */
  speed: 2.2,
  /** The head must come back above this before the next nod counts. */
  rearm: -0.12,
  cooldownMs: 180,
} as const;

type Eye = 'left' | 'right';

export class GestureDetector {
  private winkEye: Eye | null = null;
  private winkStart = 0;
  private winkSpoiled = false;
  private winkCooldownUntil = 0;

  private lastNod = 0;
  private lastNodTime = -1;
  private nodArmed = true;
  private nodCooldownUntil = 0;

  /** Feed one frame of features; returns any gestures completed on this frame. */
  update(f: FaceFeatures, nowMs: number): GestureEvent[] {
    const events: GestureEvent[] = [];
    const wink = this.updateWink(f, nowMs);
    if (wink) events.push(wink);
    if (this.updateNod(f.headNod, nowMs)) events.push('nod');
    return events;
  }

  private updateWink(f: FaceFeatures, nowMs: number): GestureEvent | null {
    const leftShut = f.blinkLeft >= WINK.closed;
    const rightShut = f.blinkRight >= WINK.closed;

    if (this.winkEye === null) {
      if (nowMs < this.winkCooldownUntil) return null;
      if (leftShut !== rightShut) {
        this.winkEye = leftShut ? 'left' : 'right';
        this.winkStart = nowMs;
        this.winkSpoiled = false;
      }
      return null;
    }

    const eye = this.winkEye;
    const shut = eye === 'left' ? leftShut : rightShut;
    const other = eye === 'left' ? f.blinkRight : f.blinkLeft;
    // Both eyes closing turns it into a blink; spoil the wink until it reopens.
    if (other > WINK.open) this.winkSpoiled = true;
    if (shut) return null;

    // The winking eye just reopened: decide whether it was a wink.
    const held = nowMs - this.winkStart;
    this.winkEye = null;
    if (this.winkSpoiled || held < WINK.minMs || held > WINK.maxMs) return null;
    this.winkCooldownUntil = nowMs + WINK.cooldownMs;
    return eye === 'left' ? 'wink-left' : 'wink-right';
  }

  private updateNod(nod: number, nowMs: number): boolean {
    const dt = this.lastNodTime < 0 ? 0 : (nowMs - this.lastNodTime) / 1000;
    const speed = dt > 0 ? (nod - this.lastNod) / dt : 0;
    this.lastNod = nod;
    this.lastNodTime = nowMs;

    if (!this.nodArmed) {
      if (nod > NOD.rearm) this.nodArmed = true;
      return false;
    }
    if (nowMs >= this.nodCooldownUntil && nod <= NOD.depth && speed <= -NOD.speed) {
      this.nodArmed = false;
      this.nodCooldownUntil = nowMs + NOD.cooldownMs;
      return true;
    }
    return false;
  }

  reset(): void {
    this.winkEye = null;
    this.winkCooldownUntil = 0;
    this.nodArmed = true;
    this.nodCooldownUntil = 0;
    this.lastNodTime = -1;
  }
}
