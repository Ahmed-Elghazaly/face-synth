/**
 * Calibration: learn what *your* relaxed face looks like, then measure every
 * expression relative to it.
 *
 * Faces differ a lot at rest. Some people's resting mouth reads as 0.15
 * "smile", some sit with brows slightly raised, and nobody holds their head
 * perfectly level for the camera. Without a baseline those offsets would hold
 * notes open or bend the pitch. So the app asks for two seconds of a relaxed
 * face, takes the per-feature median (robust to a blink in the middle), and
 * from then on reports each feature as "how far past your neutral".
 *
 * The usable range also differs: one person's widest mouth is 0.6 jawOpen,
 * another's is 0.95. Each feature's span starts at a sensible default and
 * grows to the largest movement seen, so everyone gets the full 0..1 range.
 */

import { EXPRESSION_FEATURES, POSE_FEATURES, type ExpressionFeature, type FaceFeatures, type HeadPose } from './types';

/** One uncalibrated measurement: blendshape-derived expressions and the head pose in radians. */
export interface RawFace {
  readonly expressions: Readonly<Record<ExpressionFeature, number>>;
  readonly pose: HeadPose;
}

/** Movement past neutral that counts as "all the way", before the span adapts. */
export const DEFAULT_SPAN: Readonly<Record<ExpressionFeature, number>> = {
  mouthOpen: 0.55,
  browRaise: 0.45,
  browFurrow: 0.4,
  smile: 0.6,
  pucker: 0.55,
  cheekPuff: 0.4,
  blinkLeft: 0.6,
  blinkRight: 0.6,
};

/** Head rotation (radians) that reads as -1 or 1. */
export const MAX_ANGLE = {
  headTilt: (22 * Math.PI) / 180,
  headTurn: (30 * Math.PI) / 180,
  headNod: (20 * Math.PI) / 180,
} as const;

/** Readings below this fraction of the range snap to zero, so a still face stays silent. */
export const DEAD_ZONE = 0.08;
export const POSE_DEAD_ZONE = 0.03;

const POSE_AXIS = { headTilt: 'roll', headTurn: 'yaw', headNod: 'pitch' } as const;

export const NEUTRAL_RAW: RawFace = {
  expressions: Object.fromEntries(EXPRESSION_FEATURES.map((f) => [f, 0])) as Record<ExpressionFeature, number>,
  pose: { roll: 0, yaw: 0, pitch: 0 },
};

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Remap so values under `zone` become 0 and the rest stretches back over 0..1. */
export function deadZone(v: number, zone: number): number {
  const magnitude = Math.abs(v);
  if (magnitude <= zone) return 0;
  return (Math.sign(v) * (magnitude - zone)) / (1 - zone);
}

export class Calibrator {
  private baseline: RawFace = NEUTRAL_RAW;
  private spans: Record<ExpressionFeature, number> = { ...DEFAULT_SPAN };
  private samples: RawFace[] = [];
  private collectUntil = -1;
  private collectFrom = 0;
  private calibrated = false;

  /** Start collecting a neutral face for `durationMs`. */
  begin(nowMs: number, durationMs: number): void {
    this.samples = [];
    this.collectFrom = nowMs;
    this.collectUntil = nowMs + durationMs;
  }

  get isCollecting(): boolean {
    return this.collectUntil >= 0;
  }

  /** How far through collection we are at `nowMs` (1 when not collecting). */
  progress(nowMs: number): number {
    if (!this.isCollecting) return 1;
    return Math.min(1, Math.max(0, (nowMs - this.collectFrom) / (this.collectUntil - this.collectFrom || 1)));
  }

  get isCalibrated(): boolean {
    return this.calibrated;
  }

  /**
   * Add a sample while collecting. Returns progress 0..1; on reaching 1 the
   * baseline is fixed and spans reset to their defaults.
   */
  collect(raw: RawFace, nowMs: number): number {
    if (!this.isCollecting) return this.calibrated ? 1 : 0;
    this.samples.push(raw);
    const progress = Math.min(1, (nowMs - this.collectFrom) / (this.collectUntil - this.collectFrom || 1));
    if (progress >= 1) this.finish();
    return progress;
  }

  private finish(): void {
    const pick = (fn: (s: RawFace) => number) => median(this.samples.map(fn));
    this.baseline = {
      expressions: Object.fromEntries(EXPRESSION_FEATURES.map((f) => [f, pick((s) => s.expressions[f])])) as Record<
        ExpressionFeature,
        number
      >,
      pose: { roll: pick((s) => s.pose.roll), yaw: pick((s) => s.pose.yaw), pitch: pick((s) => s.pose.pitch) },
    };
    this.spans = { ...DEFAULT_SPAN };
    this.collectUntil = -1;
    this.samples = [];
    this.calibrated = true;
  }

  /** The neutral face currently in use. */
  get neutral(): RawFace {
    return this.baseline;
  }

  /** Express a raw reading relative to neutral. Expressions 0..1, pose -1..1. */
  normalize(raw: RawFace): FaceFeatures {
    const out = {} as FaceFeatures;
    for (const f of EXPRESSION_FEATURES) {
      const base = this.baseline.expressions[f];
      const delta = raw.expressions[f] - base;
      // Grow the span to the biggest movement seen, but never past what's physically possible.
      if (delta > this.spans[f]) this.spans[f] = Math.min(delta, 1 - base);
      const span = Math.max(this.spans[f], 1e-3);
      out[f] = deadZone(Math.min(1, Math.max(0, delta / span)), DEAD_ZONE);
    }
    for (const f of POSE_FEATURES) {
      const axis = POSE_AXIS[f];
      const delta = wrapAngle(raw.pose[axis] - this.baseline.pose[axis]);
      out[f] = deadZone(Math.min(1, Math.max(-1, delta / MAX_ANGLE[f])), POSE_DEAD_ZONE);
    }
    return out;
  }
}

/** Wrap an angle difference into -π..π. */
export function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
