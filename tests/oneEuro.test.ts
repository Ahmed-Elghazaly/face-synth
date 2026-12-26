import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/synth/dsp';
import { OneEuroFilter, smoothingFactor } from '../src/face/oneEuro';

const std = (xs: number[]) => {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
};

describe('smoothingFactor', () => {
  it('approaches 1 for high cutoffs and 0 for low ones', () => {
    expect(smoothingFactor(1 / 60, 1000)).toBeGreaterThan(0.95);
    expect(smoothingFactor(1 / 60, 0.01)).toBeLessThan(0.01);
  });
});

describe('OneEuroFilter', () => {
  it('passes the first sample straight through', () => {
    expect(new OneEuroFilter().filter(0.7, 0)).toBe(0.7);
  });

  it('removes most of the jitter from a face held still', () => {
    const rand = mulberry32(1);
    const filter = new OneEuroFilter({ minCutoff: 1, beta: 0.5, derivativeCutoff: 1 });
    const raw: number[] = [];
    const out: number[] = [];
    for (let i = 0; i < 300; i++) {
      const v = 0.4 + (rand() - 0.5) * 0.06;
      raw.push(v);
      out.push(filter.filter(v, i / 30));
    }
    expect(std(out.slice(60))).toBeLessThan(std(raw.slice(60)) * 0.4);
  });

  it('follows a fast movement with less lag when beta is higher', () => {
    const run = (beta: number) => {
      const f = new OneEuroFilter({ minCutoff: 1, beta, derivativeCutoff: 1 });
      let v = 0;
      for (let i = 0; i <= 6; i++) v = f.filter(i / 6, i / 30); // 0 → 1 in 200 ms
      return v;
    };
    expect(run(5)).toBeGreaterThan(run(0) + 0.2);
  });

  it('ignores repeated timestamps and can be reset', () => {
    const f = new OneEuroFilter();
    f.filter(0, 0);
    const a = f.filter(1, 0.1);
    expect(f.filter(5, 0.1)).toBe(a);
    expect(f.velocity).toBeGreaterThan(0);
    f.reset();
    expect(f.filter(0.25, 1)).toBe(0.25);
  });
});
