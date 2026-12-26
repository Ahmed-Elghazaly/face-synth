/**
 * The demo performance: an original tune written for the Talk box patch
 * (C major pentatonic, two octaves). Notes are lane indices, 0 = C3 up to
 * 10 = C5, because the performer plays them the way you would: by tilting
 * its head to that lane.
 */

export type VowelShape = 'a' | 'e' | 'i' | 'o' | 'u';

export interface ScoreNote {
  /** Lane index, or null for a rest. */
  readonly note: number | null;
  readonly beats: number;
  readonly vowel?: VowelShape;
  /** Raise the eyebrows: a brighter tone. */
  readonly bright?: boolean;
  /** Purse into vibrato toward the end of the note. */
  readonly vibrato?: boolean;
  /** Close the mouth briefly before the next note. */
  readonly detached?: boolean;
}

export interface ScoreSection {
  readonly caption: string;
  readonly notes: readonly ScoreNote[];
  /** Nod on every beat (drums). */
  readonly nods?: boolean;
  /** Wink before the first note: right = up an octave, left = down. */
  readonly winkBefore?: 'left' | 'right';
}

export const DEMO_BPM = 100;
/** Lanes in the Talk box patch: 2 octaves of a 5-note scale, plus the top root. */
export const DEMO_LANES = 11;

const n = (note: number | null, beats: number, vowel: VowelShape = 'a', extra: Partial<ScoreNote> = {}): ScoreNote => ({
  note,
  beats,
  vowel,
  ...extra,
});

const phraseOne: ScoreNote[] = [
  n(5, 1),
  n(7, 1),
  n(8, 1.5, 'e', { bright: true }),
  n(7, 0.5, 'e'),
  n(6, 1),
  n(5, 1),
  n(4, 2, 'o', { vibrato: true }),
];

const groove: ScoreNote[] = [
  n(2, 0.5, 'a', { detached: true }),
  n(3, 0.5, 'a', { detached: true }),
  n(5, 1, 'e'),
  n(3, 0.5, 'a', { detached: true }),
  n(2, 0.5, 'a', { detached: true }),
  n(0, 1, 'o'),
  n(2, 0.5, 'a', { detached: true }),
  n(3, 0.5, 'a', { detached: true }),
  n(5, 0.5, 'e', { detached: true }),
  n(6, 0.5, 'i'),
  n(5, 1, 'a'),
  n(3, 1, 'o', { vibrato: true }),
];

export const DEMO_SCORE: readonly ScoreSection[] = [
  { caption: 'Tilt your head to change the note. Open your mouth to sing.', notes: phraseOne },
  {
    caption: 'Raise your eyebrows for a brighter tone.',
    notes: [
      n(4, 1),
      n(5, 1),
      n(6, 1, 'e'),
      n(7, 1, 'e'),
      n(8, 1, 'i', { bright: true }),
      n(9, 1, 'i', { bright: true }),
      n(8, 2, 'a', { bright: true, vibrato: true }),
    ],
  },
  {
    caption: 'Smile for "ee", purse your lips for "oo" and a vibrato.',
    notes: [
      n(10, 1.5, 'a', { bright: true }),
      n(9, 0.5, 'e'),
      n(8, 1, 'i'),
      n(7, 1, 'a'),
      n(6, 1, 'o'),
      n(7, 1, 'a'),
      n(5, 2, 'u', { vibrato: true }),
      n(null, 2),
    ],
  },
  { caption: 'Nod along to play the drums.', notes: groove, nods: true },
  { caption: 'Wink your right eye to jump up an octave.', notes: groove, nods: true, winkBefore: 'right' },
  { caption: 'Wink your left eye to come back down.', notes: [n(null, 1)], winkBefore: 'left' },
  {
    caption: 'Turn your head to pan left and right.',
    notes: [...phraseOne.slice(0, 6), n(5, 4, 'o', { vibrato: true }), n(null, 3)],
  },
];
