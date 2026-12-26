/**
 * The subset of MediaPipe's 52 ARKit-style blendshapes this app reads, and how
 * they combine into the app's own features. MediaPipe names left and right
 * from the subject's point of view when given an unmirrored image, which is
 * what we feed it.
 */

import type { ExpressionFeature } from './types';

export const USED_BLENDSHAPES = [
  'jawOpen',
  'browInnerUp',
  'browOuterUpLeft',
  'browOuterUpRight',
  'browDownLeft',
  'browDownRight',
  'mouthSmileLeft',
  'mouthSmileRight',
  'mouthPucker',
  'cheekPuff',
  'eyeBlinkLeft',
  'eyeBlinkRight',
] as const;

export type BlendshapeName = (typeof USED_BLENDSHAPES)[number];

/** Blendshape scores by name; missing names read as 0. */
export type BlendshapeScores = Partial<Record<string, number>>;

/** Each feature is the mean of these blendshapes. */
export const FEATURE_RECIPES: Readonly<Record<ExpressionFeature, readonly BlendshapeName[]>> = {
  mouthOpen: ['jawOpen'],
  browRaise: ['browInnerUp', 'browOuterUpLeft', 'browOuterUpRight'],
  browFurrow: ['browDownLeft', 'browDownRight'],
  smile: ['mouthSmileLeft', 'mouthSmileRight'],
  pucker: ['mouthPucker'],
  cheekPuff: ['cheekPuff'],
  blinkLeft: ['eyeBlinkLeft'],
  blinkRight: ['eyeBlinkRight'],
};

/** Combine raw blendshape scores into one raw (uncalibrated) value per expression feature. */
export function expressionsFromBlendshapes(scores: BlendshapeScores): Record<ExpressionFeature, number> {
  const out = {} as Record<ExpressionFeature, number>;
  for (const [feature, names] of Object.entries(FEATURE_RECIPES) as [ExpressionFeature, readonly BlendshapeName[]][]) {
    let sum = 0;
    for (const name of names) sum += clamp01(scores[name] ?? 0);
    out[feature] = sum / names.length;
  }
  return out;
}

/** Turn MediaPipe's category list into a name → score lookup. */
export function scoresFromCategories(categories: readonly { categoryName: string; score: number }[]): BlendshapeScores {
  const scores: BlendshapeScores = {};
  for (const { categoryName, score } of categories) scores[categoryName] = score;
  return scores;
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}
