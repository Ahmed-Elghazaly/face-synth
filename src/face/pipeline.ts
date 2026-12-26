/**
 * The camera's signal chain, kept free of browser APIs so it can be tested:
 * raw tracker output → calibrated features → 1€-smoothed features.
 */

import { Calibrator, type RawFace } from './calibration';
import { OneEuroFilter, type OneEuroOptions } from './oneEuro';
import { FEATURES, isPoseFeature, neutralFeatures, type FaceFeatures, type FeatureName } from './types';

/** Expressions move fast and should feel instant; pose drives pitch and wants a steadier hand. */
export const FILTER_OPTIONS: Readonly<Record<'expression' | 'pose', OneEuroOptions>> = {
  expression: { minCutoff: 2.0, beta: 4, derivativeCutoff: 1 },
  pose: { minCutoff: 0.9, beta: 2.5, derivativeCutoff: 1 },
};

export class FacePipeline {
  readonly calibrator = new Calibrator();
  private readonly filters: Record<FeatureName, OneEuroFilter>;
  private last: FaceFeatures = neutralFeatures();

  constructor() {
    this.filters = Object.fromEntries(
      FEATURES.map((f) => [f, new OneEuroFilter(FILTER_OPTIONS[isPoseFeature(f) ? 'pose' : 'expression'])]),
    ) as Record<FeatureName, OneEuroFilter>;
  }

  /**
   * Process one tracker reading. While calibrating, the face is held at
   * neutral so nothing sounds until the baseline is known.
   */
  process(raw: RawFace, nowMs: number): FaceFeatures {
    if (this.calibrator.isCollecting) {
      this.calibrator.collect(raw, nowMs);
      this.resetFilters();
      this.last = neutralFeatures();
      return this.last;
    }
    const normalized = this.calibrator.normalize(raw);
    const t = nowMs / 1000;
    const out = {} as FaceFeatures;
    for (const f of FEATURES) out[f] = this.filters[f].filter(normalized[f], t);
    this.last = out;
    return out;
  }

  /** The last output, for frames where the tracker found no face. */
  get latest(): FaceFeatures {
    return this.last;
  }

  /**
   * Let go of the face gradually when tracking is lost: expressions relax to
   * zero (so a held note fades out) while pose holds, so the pitch doesn't jump.
   */
  release(dtMs: number): FaceFeatures {
    const k = Math.exp(-dtMs / 120);
    const out = { ...this.last };
    for (const f of FEATURES) if (!isPoseFeature(f)) out[f] *= k;
    this.last = out;
    this.resetFilters();
    return out;
  }

  private resetFilters(): void {
    for (const f of FEATURES) this.filters[f].reset();
  }
}
