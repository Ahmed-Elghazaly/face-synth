import { describe, expect, it } from 'vitest';
import { Instrument } from '../src/app/Instrument';
import { buildTimeline, DemoPerformer } from '../src/face/DemoPerformer';
import { DEMO_LANES, DEMO_SCORE } from '../src/face/demoScore';
import { getPatch } from '../src/mapping/patches';

/** Play the performer through the real instrument at 60 fps, as the app does. */
function perform(seconds: number) {
  const performer = new DemoPerformer();
  const instrument = new Instrument(getPatch('talkbox'));
  const frames: { t: number; index: number; volume: number; octave: number; drum: boolean }[] = [];
  for (let ms = 0; ms <= seconds * 1000; ms += 1000 / 60) {
    const sample = performer.read(ms);
    const frame = instrument.step(sample.features, ms);
    frames.push({
      t: ms / 1000,
      index: frame.pitch.index,
      volume: frame.params.volume,
      octave: instrument.octave,
      drum: frame.drum,
    });
  }
  return { performer, frames };
}

describe('the demo performer', () => {
  const timeline = buildTimeline();
  const { frames } = perform(timeline.duration);
  const at = (t: number) => frames.reduce((best, f) => (Math.abs(f.t - t) < Math.abs(best.t - t) ? f : best));

  it('is written for the Talk box patch', () => {
    const instrument = new Instrument(getPatch('talkbox'));
    expect(instrument.notes).toHaveLength(DEMO_LANES);
  });

  it('plays every note of the score, in tune, by tilting its head', () => {
    for (const note of timeline.notes) {
      if (note.note === null) continue;
      const mid = at((note.start + note.end) / 2);
      expect(mid.index, `note at ${note.start.toFixed(2)}s`).toBe(note.note);
      expect(mid.volume).toBeGreaterThan(0.3);
    }
  });

  it('is silent on rests', () => {
    for (const note of timeline.notes) {
      if (note.note !== null || note.end - note.start < 0.3) continue;
      expect(at((note.start + note.end) / 2).volume).toBeLessThan(0.02);
    }
  });

  it('closes its mouth between detached notes', () => {
    const detached = timeline.notes.find((n, i) => n.release && timeline.notes[i + 1]?.note !== null)!;
    expect(at(detached.end - 0.005).volume).toBeLessThan(at((detached.start + detached.end) / 2).volume);
  });

  it('nods on the beat in the groove sections, and the nods play drums', () => {
    const drums = frames.filter((f) => f.drum).length;
    expect(drums).toBe(timeline.beats.length);
  });

  it('winks up an octave and back down, as the score says', () => {
    const changes = frames.map((f) => f.octave).filter((o, i, all) => i === 0 || o !== all[i - 1]);
    expect(changes).toEqual([0, 1, 0]);
    expect(DEMO_SCORE.filter((s) => s.winkBefore)).toHaveLength(2);
  });

  it('is deterministic and loops', () => {
    const a = new DemoPerformer();
    const b = new DemoPerformer();
    a.read(1000);
    b.read(1000);
    expect(a.read(4321).features).toEqual(b.read(4321).features);
    const p = new DemoPerformer();
    p.read(0);
    expect(p.loopTime(timeline.duration * 1000 + 500)).toBeCloseTo(0.5);
  });

  it('shows a caption for each section', () => {
    const p = new DemoPerformer();
    p.read(0);
    expect(p.caption(0)).toBe(DEMO_SCORE[0]!.caption);
    const last = timeline.sections.at(-1)!;
    expect(p.caption((last.start + 0.1) * 1000)).toBe(last.caption);
  });

  it('adapts its head tilt to patches with more lanes', () => {
    const p = new DemoPerformer();
    expect(p.tiltFor(10)).toBe(1);
    p.setLanes(15);
    expect(p.tiltFor(7)).toBe(0);
    expect(p.tiltFor(99)).toBe(1);
    p.dispose();
  });
});
