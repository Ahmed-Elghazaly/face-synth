/**
 * Scales as cent offsets from the root within one octave. Cents rather than
 * semitones so maqam scales can use their real quarter tones: a synth has no
 * frets, so there's no reason to round Rast's E half-flat to E or E♭.
 */

export interface Scale {
  readonly id: string;
  readonly name: string;
  readonly cents: readonly number[];
  /** One line on the character of the scale. */
  readonly blurb: string;
}

export const SCALES = [
  {
    id: 'majorPentatonic',
    name: 'Major pentatonic',
    cents: [0, 200, 400, 700, 900],
    blurb: 'Five notes with no wrong ones. Bright and folky.',
  },
  {
    id: 'minorPentatonic',
    name: 'Minor pentatonic',
    cents: [0, 300, 500, 700, 1000],
    blurb: 'The rock and blues workhorse.',
  },
  { id: 'blues', name: 'Blues', cents: [0, 300, 500, 600, 700, 1000], blurb: 'Minor pentatonic plus the flat fifth.' },
  { id: 'major', name: 'Major', cents: [0, 200, 400, 500, 700, 900, 1100], blurb: 'Do re mi.' },
  { id: 'dorian', name: 'Dorian', cents: [0, 200, 300, 500, 700, 900, 1000], blurb: 'Minor, with a hopeful sixth.' },
  {
    id: 'hijaz',
    name: 'Maqam Hijaz',
    cents: [0, 100, 400, 500, 700, 800, 1000],
    blurb: 'The wide step from the 2nd to the 3rd gives Hijaz its unmistakable sound.',
  },
  {
    id: 'rast',
    name: 'Maqam Rast',
    cents: [0, 200, 350, 500, 700, 900, 1050],
    blurb: 'Uses true quarter tones on the 3rd and 7th, which no piano can play.',
  },
  {
    id: 'hirajoshi',
    name: 'Hirajōshi',
    cents: [0, 200, 300, 700, 800],
    blurb: 'A Japanese pentatonic, airy and open.',
  },
  {
    id: 'chromatic',
    name: 'Chromatic',
    cents: [0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100],
    blurb: 'Every semitone. Best with snapping turned down.',
  },
] as const satisfies readonly Scale[];

export type ScaleId = (typeof SCALES)[number]['id'];

export function getScale(id: ScaleId): Scale {
  return SCALES.find((s) => s.id === id) ?? SCALES[0];
}

/**
 * Every note of the scale from `rootMidi` up to `octaves` octaves higher,
 * including the top root, as fractional MIDI numbers.
 */
export function scaleNotes(scale: Scale, rootMidi: number, octaves: number): number[] {
  const notes: number[] = [];
  for (let octave = 0; octave < octaves; octave++) {
    for (const cents of scale.cents) notes.push(rootMidi + octave * 12 + cents / 100);
  }
  notes.push(rootMidi + octaves * 12);
  return notes;
}
