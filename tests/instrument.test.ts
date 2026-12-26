import { describe, expect, it } from 'vitest';
import { Instrument, OCTAVE_RANGE } from '../src/app/Instrument';
import { getPatch } from '../src/mapping/patches';
import { face } from './helpers';

describe('Instrument', () => {
  it('turns head tilt into pitch and mouth into volume', () => {
    const i = new Instrument(getPatch('talkbox'));
    const low = i.step(face({ headTilt: -1, mouthOpen: 1 }), 0);
    expect(low.midi).toBe(48);
    expect(low.params.volume).toBe(1);
    const high = i.step(face({ headTilt: 1 }), 16);
    expect(high.midi).toBe(72);
    expect(high.params.volume).toBe(0);
  });

  it('shifts octaves within range', () => {
    const i = new Instrument(getPatch('talkbox'));
    for (let k = 0; k < 5; k++) i.shiftOctave(1);
    expect(i.octave).toBe(OCTAVE_RANGE.max);
    expect(i.step(face({ headTilt: -1 }), 0).midi).toBe(48 + OCTAVE_RANGE.max * 12);
    i.resetOctave();
    expect(i.octave).toBe(0);
    for (let k = 0; k < 5; k++) i.shiftOctave(-1);
    expect(i.octave).toBe(OCTAVE_RANGE.min);
  });

  it('only drums on nods when the patch (or the user) says so', () => {
    const i = new Instrument(getPatch('theremin'));
    expect(i.drumsOn).toBe(false);
    let clock = 0;
    const nod = () => {
      let drum = false;
      i.step(face(), clock);
      for (let t = 16; t < 200; t += 16) drum ||= i.step(face({ headNod: -0.7 }), clock + t).drum;
      i.step(face(), clock + 400);
      clock += 1000;
      return drum;
    };
    expect(nod()).toBe(false);
    i.setDrums(true);
    expect(nod()).toBe(true);
  });

  it('rewires and resets the patch bay', () => {
    const i = new Instrument(getPatch('talkbox'));
    i.connect('pitch', 'headTurn');
    expect(i.step(face({ headTurn: 1, headTilt: -1 }), 0).midi).toBe(72);
    i.connect('pitch', null);
    expect(i.routes.some((r) => r.target === 'pitch')).toBe(false);
    i.setPatch(getPatch('talkbox'));
    expect(i.routes.find((r) => r.target === 'pitch')?.source).toBe('headTilt');
  });

  it('retunes to a new scale and root', () => {
    const i = new Instrument(getPatch('talkbox'));
    i.setTuning({ scale: 'hijaz', root: 50 });
    expect(i.notes).toHaveLength(15);
    expect(i.notes[0]).toBe(50);
    expect(i.notes[2]).toBe(54); // the augmented second: E♭ → F♯
    expect(i.tuning.snap).toBe(getPatch('talkbox').snap);
    i.setPatch(getPatch('hijaz'));
    expect(i.patch.id).toBe('hijaz');
    i.setRoutes([]);
    expect(i.routes).toEqual([]);
  });
});
