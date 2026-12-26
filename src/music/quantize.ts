/**
 * Turns a continuous control (0..1, usually head tilt) into a pitch.
 *
 * The control range is split into equal-width lanes, one per scale note, so
 * every note is equally easy to hit whatever the interval sizes. The note
 * you're on only changes once you're clearly into the next lane (hysteresis),
 * so a wobbly head doesn't flicker between neighbours.
 *
 * "Snap" blends between two instruments: at 0 the pitch slides continuously
 * like a theremin; at 1 it locks to the scale like a keyboard. In between, you
 * get a voice-like slide that leans into each note.
 */

export interface QuantizerOptions {
  /** The scale's notes in ascending order, as fractional MIDI numbers. */
  readonly notes: readonly number[];
  /** 0 = continuous glide, 1 = locked to the nearest scale note. */
  readonly snap: number;
  /** Extra lane width (in lanes) needed to leave the current note. */
  readonly hysteresis: number;
}

export interface PitchReading {
  /** The pitch to play, fractional MIDI. */
  readonly midi: number;
  /** Index into `notes` of the note currently held. */
  readonly index: number;
  /** The scale note currently held. */
  readonly target: number;
  /** Continuous position in lanes (0 = lowest note), for drawing. */
  readonly position: number;
}

export const DEFAULT_HYSTERESIS = 0.18;

export class PitchQuantizer {
  private current = -1;

  constructor(private options: QuantizerOptions) {
    if (options.notes.length < 2) throw new RangeError('A quantizer needs at least two notes');
  }

  configure(options: Partial<QuantizerOptions>): void {
    const next = { ...this.options, ...options };
    if (next.notes.length < 2) throw new RangeError('A quantizer needs at least two notes');
    if (next.notes !== this.options.notes) this.current = -1;
    this.options = next;
  }

  get notes(): readonly number[] {
    return this.options.notes;
  }

  /** Map a control value (clamped to 0..1) to a pitch. */
  update(control: number): PitchReading {
    const { notes, snap, hysteresis } = this.options;
    const last = notes.length - 1;
    const position = Math.min(1, Math.max(0, Number.isFinite(control) ? control : 0)) * last;

    if (this.current < 0 || Math.abs(position - this.current) > 0.5 + hysteresis) {
      this.current = Math.min(last, Math.max(0, Math.round(position)));
    }

    // Continuous pitch: interpolate between neighbouring scale notes.
    const lower = Math.min(last - 1, Math.floor(position));
    const frac = position - lower;
    const continuous = notes[lower]! + (notes[lower + 1]! - notes[lower]!) * frac;
    const target = notes[this.current]!;
    const s = Math.min(1, Math.max(0, snap));
    return { midi: continuous + (target - continuous) * s, index: this.current, target, position };
  }

  /** The control value (0..1) at the centre of note `index`: the inverse of {@link update}. */
  controlFor(index: number): number {
    return Math.min(1, Math.max(0, index / (this.options.notes.length - 1)));
  }
}

/**
 * Where a pitch sits in lane units (0 = lowest note), interpolating between
 * scale notes: the inverse of the continuous mapping, for drawing.
 */
export function laneOf(midi: number, notes: readonly number[]): number {
  if (notes.length === 0) return 0;
  if (midi <= notes[0]!) return 0;
  for (let i = 0; i < notes.length - 1; i++) {
    const lo = notes[i]!;
    const hi = notes[i + 1]!;
    if (midi <= hi) return i + (midi - lo) / (hi - lo || 1);
  }
  return notes.length - 1;
}
