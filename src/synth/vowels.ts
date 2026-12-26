/**
 * Vowel formants for the talk-box stage.
 *
 * A vowel is mostly defined by its first three formants: resonant peaks the
 * shape of your mouth puts on the buzz of your vocal folds. F1 tracks how open
 * the jaw is, F2 how far forward the tongue sits. Run a bright sawtooth
 * through three band-pass filters at those frequencies and it starts to talk.
 *
 * Vowels live on a 2D chart (open × front) much like the phonetician's vowel
 * trapezoid. The face supplies a point on it; we blend the nearby vowels by
 * inverse-distance weighting, so sliding from smile to pucker morphs smoothly
 * from "ee" through "eh" and "ah" to "oo" without steps.
 *
 * Formant values are averaged adult figures (after Peterson & Barney 1952 and
 * the Csound formant tables), rounded.
 */

export interface Formant {
  /** Centre frequency in Hz. */
  readonly freq: number;
  /** Linear gain relative to the first formant. */
  readonly gain: number;
  /** Band-pass Q (centre frequency / bandwidth). */
  readonly q: number;
}

export interface Vowel {
  readonly symbol: string;
  /** Spoken like the vowel in... */
  readonly example: string;
  /** Position on the chart: 0 = closed, 1 = open. */
  readonly open: number;
  /** 0 = back/rounded, 1 = front/spread. */
  readonly front: number;
  readonly formants: readonly [Formant, Formant, Formant];
}

export const VOWELS: readonly Vowel[] = [
  {
    symbol: 'a',
    example: 'father',
    open: 1,
    front: 0.5,
    formants: [
      { freq: 760, gain: 1, q: 9 },
      { freq: 1220, gain: 0.5, q: 11 },
      { freq: 2600, gain: 0.25, q: 15 },
    ],
  },
  {
    symbol: 'e',
    example: 'bed',
    open: 0.55,
    front: 0.85,
    formants: [
      { freq: 530, gain: 1, q: 8 },
      { freq: 1850, gain: 0.45, q: 14 },
      { freq: 2500, gain: 0.3, q: 16 },
    ],
  },
  {
    symbol: 'i',
    example: 'see',
    open: 0.1,
    front: 1,
    formants: [
      { freq: 290, gain: 1, q: 7 },
      { freq: 2250, gain: 0.35, q: 15 },
      { freq: 2900, gain: 0.3, q: 18 },
    ],
  },
  {
    symbol: 'o',
    example: 'thought',
    open: 0.55,
    front: 0.15,
    formants: [
      { freq: 500, gain: 1, q: 8 },
      { freq: 850, gain: 0.55, q: 9 },
      { freq: 2400, gain: 0.15, q: 15 },
    ],
  },
  {
    symbol: 'u',
    example: 'blue',
    open: 0.1,
    front: 0,
    formants: [
      { freq: 320, gain: 1, q: 7 },
      { freq: 800, gain: 0.35, q: 9 },
      { freq: 2300, gain: 0.1, q: 15 },
    ],
  },
];

/** Blend the vowel table at a point on the chart. Both inputs are clamped to 0..1. */
export function blendVowel(open: number, front: number): { formants: Formant[]; nearest: Vowel } {
  const o = clamp01(open);
  const f = clamp01(front);
  let total = 0;
  let nearest = VOWELS[0]!;
  let nearestDistance = Infinity;
  const weights = VOWELS.map((v) => {
    const d2 = (v.open - o) ** 2 + (v.front - f) ** 2;
    if (d2 < nearestDistance) {
      nearestDistance = d2;
      nearest = v;
    }
    // Power-4 falloff keeps each vowel distinct near its own corner.
    const w = 1 / (d2 * d2 + 1e-6);
    total += w;
    return w;
  });
  const formants = [0, 1, 2].map((k) => {
    let logFreq = 0;
    let gain = 0;
    let q = 0;
    VOWELS.forEach((v, i) => {
      const w = weights[i]! / total;
      // Blend frequency on a log scale: the ear hears intervals, not hertz.
      logFreq += w * Math.log(v.formants[k]!.freq);
      gain += w * v.formants[k]!.gain;
      q += w * v.formants[k]!.q;
    });
    return { freq: Math.exp(logFreq), gain, q };
  });
  return { formants, nearest };
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5;
}
