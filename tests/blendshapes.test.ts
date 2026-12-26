import { describe, expect, it } from 'vitest';
import { expressionsFromBlendshapes, FEATURE_RECIPES, scoresFromCategories } from '../src/face/blendshapes';
import { EXPRESSION_FEATURES } from '../src/face/types';

describe('blendshapes', () => {
  it('has a recipe for every expression feature', () => {
    expect(Object.keys(FEATURE_RECIPES).sort()).toEqual([...EXPRESSION_FEATURES].sort());
  });

  it('averages the blendshapes in each recipe', () => {
    const e = expressionsFromBlendshapes({
      jawOpen: 0.6,
      mouthSmileLeft: 0.2,
      mouthSmileRight: 0.4,
      browInnerUp: 0.3,
      browOuterUpLeft: 0.6,
      browOuterUpRight: 0.9,
    });
    expect(e.mouthOpen).toBeCloseTo(0.6);
    expect(e.smile).toBeCloseTo(0.3);
    expect(e.browRaise).toBeCloseTo(0.6);
    expect(e.pucker).toBe(0);
  });

  it('clamps bad values', () => {
    const e = expressionsFromBlendshapes({ jawOpen: 1.4, mouthPucker: Number.NaN, cheekPuff: -1 });
    expect(e.mouthOpen).toBe(1);
    expect(e.pucker).toBe(0);
    expect(e.cheekPuff).toBe(0);
  });

  it("reads MediaPipe's category list", () => {
    const scores = scoresFromCategories([
      { categoryName: 'jawOpen', score: 0.5 },
      { categoryName: 'eyeBlinkLeft', score: 0.9 },
    ]);
    expect(expressionsFromBlendshapes(scores).blinkLeft).toBeCloseTo(0.9);
  });
});
