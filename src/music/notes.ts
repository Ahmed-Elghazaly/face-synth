/** Pitch helpers. MIDI numbers may be fractional: 60.5 is a quarter tone above middle C. */

export const A4_MIDI = 69;
export const A4_HZ = 440;

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'] as const;

export function midiToHz(midi: number): number {
  return A4_HZ * 2 ** ((midi - A4_MIDI) / 12);
}

export function hzToMidi(hz: number): number {
  return A4_MIDI + 12 * Math.log2(hz / A4_HZ);
}

/** Pitch class name of a whole MIDI note, e.g. 61 → "C♯". */
export function pitchClassName(midi: number): string {
  return NAMES[((Math.round(midi) % 12) + 12) % 12]!;
}

export interface NoteLabel {
  /** Name with octave, e.g. "A4". */
  readonly name: string;
  /** Distance from that equal-tempered note, in cents (-50..50). */
  readonly cents: number;
}

/** Name the nearest equal-tempered note and how far off it the pitch is. */
export function noteLabel(midi: number): NoteLabel {
  const nearest = Math.round(midi);
  const octave = Math.floor(nearest / 12) - 1;
  return { name: `${pitchClassName(nearest)}${octave}`, cents: Math.round((midi - nearest) * 100) };
}

/** Short display form: "A4", or "E♭3 +50¢" for microtonal notes. */
export function formatNote(midi: number): string {
  const { name, cents } = noteLabel(midi);
  if (Math.abs(cents) < 5) return name;
  return `${name} ${cents > 0 ? '+' : '−'}${Math.abs(cents)}¢`;
}
