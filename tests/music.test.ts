import { describe, expect, it } from 'vitest';
import { formatNote, hzToMidi, midiToHz, noteLabel, pitchClassName } from '../src/music/notes';
import { DEFAULT_HYSTERESIS, laneOf, PitchQuantizer } from '../src/music/quantize';
import { getScale, SCALES, scaleNotes } from '../src/music/scales';

describe('notes', () => {
  it('converts between MIDI and hertz', () => {
    expect(midiToHz(69)).toBe(440);
    expect(midiToHz(57)).toBeCloseTo(220);
    expect(hzToMidi(261.6256)).toBeCloseTo(60, 3);
  });

  it('names notes, including microtonal ones', () => {
    expect(pitchClassName(61)).toBe('C♯');
    expect(pitchClassName(-1)).toBe('B');
    expect(noteLabel(60)).toEqual({ name: 'C4', cents: 0 });
    expect(formatNote(69)).toBe('A4');
    expect(formatNote(63.5)).toBe('E4 −50¢');
    expect(formatNote(62.3)).toBe('D4 +30¢');
  });
});

describe('scales', () => {
  it('are ascending, start on the root and stay within an octave', () => {
    for (const scale of SCALES) {
      expect(scale.cents[0]).toBe(0);
      scale.cents.forEach((c, i) => {
        if (i > 0) expect(c).toBeGreaterThan(scale.cents[i - 1]!);
        expect(c).toBeLessThan(1200);
      });
    }
  });

  it('keeps the real quarter tones of maqam Rast', () => {
    const notes = scaleNotes(getScale('rast'), 60, 1);
    expect(notes[2]).toBeCloseTo(63.5);
    expect(notes[6]).toBeCloseTo(70.5);
  });

  it('spans the requested octaves including the top root', () => {
    const notes = scaleNotes(getScale('majorPentatonic'), 48, 2);
    expect(notes).toHaveLength(11);
    expect(notes.at(-1)).toBe(72);
  });

  it('falls back to the first scale for an unknown id', () => {
    expect(getScale('nope' as never).id).toBe(SCALES[0].id);
  });
});

describe('PitchQuantizer', () => {
  const notes = scaleNotes(getScale('majorPentatonic'), 48, 2); // 11 lanes
  const lane = 1 / (notes.length - 1);

  it('locks to scale notes at full snap', () => {
    const q = new PitchQuantizer({ notes, snap: 1, hysteresis: DEFAULT_HYSTERESIS });
    expect(q.update(0).midi).toBe(48);
    expect(q.update(0.5).midi).toBe(notes[5]);
    expect(q.update(1).midi).toBe(72);
  });

  it('glides continuously at zero snap', () => {
    const q = new PitchQuantizer({ notes, snap: 0, hysteresis: 0 });
    // Half way between C3 (48) and D3 (50).
    expect(q.update(lane / 2).midi).toBeCloseTo(49);
  });

  it('holds the current note against small wobbles', () => {
    const q = new PitchQuantizer({ notes, snap: 1, hysteresis: 0.2 });
    expect(q.update(5 * lane).index).toBe(5);
    // Just past the lane boundary: not far enough to switch.
    expect(q.update(5.6 * lane).index).toBe(5);
    expect(q.update(5.75 * lane).index).toBe(6);
    // And back: the boundary for coming down is lower.
    expect(q.update(5.4 * lane).index).toBe(6);
    expect(q.update(5.2 * lane).index).toBe(5);
  });

  it('clamps bad input and maps lanes back to controls', () => {
    const q = new PitchQuantizer({ notes, snap: 1, hysteresis: 0.2 });
    expect(q.update(Number.NaN).index).toBe(0);
    expect(q.update(7).index).toBe(10);
    expect(q.controlFor(5)).toBeCloseTo(0.5);
    expect(q.update(q.controlFor(3)).index).toBe(3);
  });

  it('re-picks the note when the scale changes and refuses a one-note scale', () => {
    const q = new PitchQuantizer({ notes, snap: 1, hysteresis: 0.2 });
    q.update(0.5);
    const minor = scaleNotes(getScale('minorPentatonic'), 48, 2);
    q.configure({ notes: minor });
    expect(q.update(0.5).target).toBe(minor[5]);
    expect(() => {
      q.configure({ notes: [60] });
    }).toThrow(RangeError);
    expect(() => new PitchQuantizer({ notes: [60], snap: 1, hysteresis: 0 })).toThrow(RangeError);
  });

  it('finds where a pitch sits between lanes', () => {
    expect(laneOf(47, notes)).toBe(0);
    expect(laneOf(49, notes)).toBeCloseTo(0.5);
    expect(laneOf(notes[7]!, notes)).toBeCloseTo(7);
    expect(laneOf(90, notes)).toBe(10);
    expect(laneOf(60, [])).toBe(0);
  });
});
