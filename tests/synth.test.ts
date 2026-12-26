import { describe, expect, it } from 'vitest';
import { driveCurve, mulberry32, reverbImpulse } from '../src/synth/dsp';
import { blendVowel, VOWELS } from '../src/synth/vowels';

describe('blendVowel', () => {
  it('returns each vowel’s own formants at its corner of the chart', () => {
    for (const v of VOWELS) {
      const { formants, nearest } = blendVowel(v.open, v.front);
      expect(nearest.symbol).toBe(v.symbol);
      formants.forEach((f, i) => {
        expect(f.freq).toBeCloseTo(v.formants[i]!.freq, -1);
      });
    }
  });

  it('morphs smoothly between vowels', () => {
    let last = blendVowel(1, 0.5).formants[1]!.freq;
    // Sweep from "a" to "i": F2 should rise steadily.
    for (let k = 1; k <= 20; k++) {
      const t = k / 20;
      const f2 = blendVowel(1 - t * 0.9, 0.5 + t * 0.5).formants[1]!.freq;
      expect(f2).toBeGreaterThanOrEqual(last - 1);
      last = f2;
    }
  });

  it('clamps and tolerates bad input', () => {
    expect(blendVowel(5, -3).nearest.symbol).toBe(blendVowel(1, 0).nearest.symbol);
    expect(blendVowel(Number.NaN, Number.NaN).formants).toHaveLength(3);
  });
});

describe('dsp', () => {
  it('generates the same reverb every time', () => {
    const [a] = reverbImpulse(8000, 0.5);
    const [b] = reverbImpulse(8000, 0.5);
    expect(a).toEqual(b);
  });

  it('makes a decaying, normalised stereo impulse with a pre-delay', () => {
    const [left, right] = reverbImpulse(8000, 1);
    expect(left).toHaveLength(8000);
    expect(left[0]).toBe(0);
    const energy = (from: number, to: number) => left.slice(from, to).reduce((s, v) => s + v * v, 0);
    expect(energy(200, 1200)).toBeGreaterThan(energy(6000, 7000) * 20);
    expect(left.reduce((s, v) => s + v * v, 0)).toBeCloseTo(0.81, 2);
    expect(left).not.toEqual(right);
  });

  it('builds an odd-symmetric soft clipper spanning -1..1', () => {
    for (const amount of [0, 0.5, 1]) {
      const c = driveCurve(amount, 101);
      expect(c[0]).toBeCloseTo(-1);
      expect(c[100]).toBeCloseTo(1);
      expect(c[50]).toBeCloseTo(0);
      expect(c[25]).toBeCloseTo(-c[75]!);
    }
    // More drive bends the curve harder.
    expect(driveCurve(1, 101)[60]!).toBeGreaterThan(driveCurve(0, 101)[60]!);
  });

  it('has a uniform-looking PRNG in [0, 1)', () => {
    const r = mulberry32(42);
    const xs = Array.from({ length: 1000 }, r);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
    expect(xs.reduce((a, b) => a + b) / xs.length).toBeCloseTo(0.5, 1);
  });
});
