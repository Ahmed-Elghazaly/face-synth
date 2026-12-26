/**
 * The synth's controls. Every control is routed as a plain 0..1 value; this
 * file is the one place that knows what 0..1 means in hertz, cents or seconds.
 * Keeping the curves here (not in the audio code) makes them testable and
 * lets the UI print real units.
 */

export const PARAMS = [
  'pitch',
  'volume',
  'cutoff',
  'resonance',
  'vowelOpen',
  'vowelFront',
  'vibrato',
  'drive',
  'pan',
  'detune',
  'echo',
  'space',
] as const;

export type ParamName = (typeof PARAMS)[number];
export type ParamValues = Record<ParamName, number>;

export interface ParamInfo {
  readonly label: string;
  /** What the control does, for the patch bay's tooltip. */
  readonly hint: string;
  /** Value when nothing is routed to it and the patch doesn't say. */
  readonly fallback: number;
  /** The value in real units, for display. */
  format(v: number): string;
}

const MIN_CUTOFF = 90;
const MAX_CUTOFF = 14000;

/** Low-pass cutoff in Hz, exponential so each step sounds equally big. */
export const cutoffHz = (v: number) => MIN_CUTOFF * (MAX_CUTOFF / MIN_CUTOFF) ** clamp01(v);
/** Filter resonance (Q). Squared so most of the travel is in the musical range. */
export const resonanceQ = (v: number) => 0.7 + clamp01(v) ** 2 * 17;
/** Output gain. Squared to follow loudness perception. */
export const volumeGain = (v: number) => clamp01(v) ** 2 * 0.8;
/** Vibrato depth in cents. */
export const vibratoCents = (v: number) => clamp01(v) * 45;
/** Pan position, -1 (left) to 1 (right), kept off the extremes. */
export const panPosition = (v: number) => (clamp01(v) * 2 - 1) * 0.85;
/** Spread between the two oscillators in cents. */
export const detuneCents = (v: number) => clamp01(v) * 28;
/** Send levels for the delay and reverb. */
export const echoSend = (v: number) => clamp01(v) * 0.65;
export const spaceSend = (v: number) => clamp01(v) * 0.9;

export const PARAM_INFO: Readonly<Record<ParamName, ParamInfo>> = {
  pitch: { label: 'Pitch', hint: 'Which note plays, through the scale', fallback: 0.5, format: pct },
  volume: { label: 'Volume', hint: 'How loud; at zero the voice is silent', fallback: 0, format: pct },
  cutoff: {
    label: 'Brightness',
    hint: 'Low-pass filter cutoff: dark and muffled to bright and buzzy',
    fallback: 0.6,
    format: (v) => formatHz(cutoffHz(v)),
  },
  resonance: {
    label: 'Resonance',
    hint: 'Filter emphasis around the cutoff: the "squelch"',
    fallback: 0.2,
    format: (v) => `Q ${resonanceQ(v).toFixed(1)}`,
  },
  vowelOpen: {
    label: 'Vowel: open',
    hint: 'Talk-box formants, from a closed "oo/ee" to an open "ah"',
    fallback: 0.5,
    format: pct,
  },
  vowelFront: {
    label: 'Vowel: front',
    hint: 'Talk-box formants, from a rounded "oh/oo" to a spread "eh/ee"',
    fallback: 0.5,
    format: pct,
  },
  vibrato: {
    label: 'Vibrato',
    hint: 'Pitch wobble depth',
    fallback: 0,
    format: (v) => `${Math.round(vibratoCents(v))}¢`,
  },
  drive: { label: 'Drive', hint: 'Soft-clipping distortion before the filter', fallback: 0.1, format: pct },
  pan: {
    label: 'Pan',
    hint: 'Left to right in the stereo field',
    fallback: 0.5,
    format: (v) => {
      const p = panPosition(v);
      if (Math.abs(p) < 0.05) return 'centre';
      return `${Math.round(Math.abs(p) * 100)}% ${p < 0 ? 'L' : 'R'}`;
    },
  },
  detune: {
    label: 'Detune',
    hint: 'Spread between the two oscillators: thin to wide and chorused',
    fallback: 0.25,
    format: (v) => `${Math.round(detuneCents(v))}¢`,
  },
  echo: { label: 'Echo', hint: 'How much goes to the tempo delay', fallback: 0.15, format: pct },
  space: { label: 'Space', hint: 'How much goes to the reverb', fallback: 0.3, format: pct },
};

export function defaultParams(overrides: Partial<ParamValues> = {}): ParamValues {
  const out = {} as ParamValues;
  for (const p of PARAMS) out[p] = clamp01(overrides[p] ?? PARAM_INFO[p].fallback);
  return out;
}

export function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

function pct(v: number): string {
  return `${Math.round(clamp01(v) * 100)}%`;
}

export function formatHz(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1)} kHz` : `${Math.round(hz)} Hz`;
}
