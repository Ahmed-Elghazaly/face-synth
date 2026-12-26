import { describe, expect, it } from 'vitest';
import { Instrument } from '../src/app/Instrument';
import { PuppetFace, snapToLane } from '../src/face/PuppetFace';
import { getPatch } from '../src/mapping/patches';

/** Advance the puppet for `ms`, feeding the instrument; returns the last frame. */
function run(puppet: PuppetFace, instrument: Instrument, fromMs: number, ms: number) {
  let frame = instrument.step(puppet.read(fromMs).features, fromMs);
  for (let t = fromMs; t <= fromMs + ms; t += 16) frame = instrument.step(puppet.read(t).features, t);
  return frame;
}

describe('PuppetFace', () => {
  it('sings while the pointer is down, with pitch from x and brightness from y', () => {
    const puppet = new PuppetFace();
    const instrument = new Instrument(getPatch('talkbox'));
    puppet.pointer(0.95, 0.1, true);
    let frame = run(puppet, instrument, 0, 600);
    expect(frame.params.volume).toBeGreaterThan(0.7);
    expect(frame.pitch.index).toBe(10);
    expect(frame.params.cutoff).toBeGreaterThan(0.8);
    puppet.pointer(0.05, 0.9, true);
    frame = run(puppet, instrument, 600, 600);
    expect(frame.pitch.index).toBe(0);
    puppet.pointer(0.05, 0.9, false);
    frame = run(puppet, instrument, 1200, 600);
    expect(frame.params.volume).toBeLessThan(0.01);
  });

  it('steps one note per arrow key and sings with Space', () => {
    const puppet = new PuppetFace(11);
    const instrument = new Instrument(getPatch('talkbox'));
    expect(puppet.key(' ', true, 0)).toBe(true);
    for (let i = 0; i < 3; i++) puppet.key('ArrowRight', true, 0);
    const frame = run(puppet, instrument, 0, 800);
    expect(frame.pitch.index).toBe(8); // centre lane 5, plus three
    expect(frame.params.volume).toBeGreaterThan(0.7);
    expect(puppet.key('z', true, 0)).toBe(false);
    puppet.key(' ', false, 800);
    expect(run(puppet, instrument, 800, 600).params.volume).toBeLessThan(0.01);
  });

  it('winks and nods on Q, P and N, which the instrument hears as gestures', () => {
    const puppet = new PuppetFace();
    const instrument = new Instrument(getPatch('talkbox'));
    run(puppet, instrument, 0, 200);
    puppet.key('p', true, 200);
    run(puppet, instrument, 200, 600);
    expect(instrument.octave).toBe(1);
    puppet.key('q', true, 800);
    run(puppet, instrument, 800, 600);
    expect(instrument.octave).toBe(0);
    puppet.key('n', true, 1400);
    let drums = 0;
    for (let t = 1400; t < 1900; t += 16) if (instrument.step(puppet.read(t).features, t).drum) drums++;
    expect(drums).toBe(1);
  });

  it('smiles, puckers, frowns and raises brows from keys', () => {
    const puppet = new PuppetFace();
    for (const k of ['e', 'o', 'f']) puppet.key(k, true, 0);
    puppet.key('ArrowUp', true, 0);
    puppet.key('ArrowUp', true, 0);
    puppet.key('ArrowDown', true, 0);
    puppet.read(0);
    const f = puppet.read(1000).features;
    expect(f.smile).toBeGreaterThan(0.8);
    expect(f.pucker).toBeGreaterThan(0.8);
    expect(f.browFurrow).toBeGreaterThan(0.8);
    expect(f.browRaise).toBeCloseTo(0.25, 1);
    puppet.dispose();
    puppet.setLanes(1);
  });

  it('snaps tilt to lane centres', () => {
    expect(snapToLane(0.04, 11)).toBe(0);
    expect(snapToLane(0.17, 11)).toBeCloseTo(0.2);
    expect(snapToLane(5, 11)).toBe(1);
  });
});
