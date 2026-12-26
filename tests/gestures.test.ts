import { describe, expect, it } from 'vitest';
import { GestureDetector, NOD, WINK, type GestureEvent } from '../src/face/gestures';
import type { FaceFeatures } from '../src/face/types';
import { face } from './helpers';

/** Run a timeline of [durationMs, features] segments at 60 fps; collect events. */
function play(segments: [number, Partial<FaceFeatures>][], detector = new GestureDetector()): GestureEvent[] {
  const events: GestureEvent[] = [];
  let t = 0;
  for (const [ms, f] of segments) {
    const end = t + ms;
    for (; t < end; t += 1000 / 60) events.push(...detector.update(face(f), t));
  }
  return events;
}

describe('winks', () => {
  it('detects a left and a right wink', () => {
    expect(
      play([
        [100, {}],
        [250, { blinkLeft: 0.9 }],
        [100, {}],
      ]),
    ).toEqual(['wink-left']);
    expect(
      play([
        [100, {}],
        [250, { blinkRight: 0.9 }],
        [100, {}],
      ]),
    ).toEqual(['wink-right']);
  });

  it('ignores ordinary blinks, twitches and eyes held shut', () => {
    expect(
      play([
        [100, {}],
        [200, { blinkLeft: 0.9, blinkRight: 0.9 }],
        [100, {}],
      ]),
    ).toEqual([]);
    expect(
      play([
        [100, {}],
        [WINK.minMs / 2, { blinkLeft: 0.9 }],
        [100, {}],
      ]),
    ).toEqual([]);
    expect(
      play([
        [100, {}],
        [WINK.maxMs + 200, { blinkRight: 0.9 }],
        [100, {}],
      ]),
    ).toEqual([]);
  });

  it('spoils a wink that turns into a blink', () => {
    expect(
      play([
        [100, {}],
        [120, { blinkLeft: 0.9 }],
        [120, { blinkLeft: 0.9, blinkRight: 0.9 }],
        [100, {}],
      ]),
    ).toEqual([]);
  });

  it('waits for the cooldown before the next wink', () => {
    const quick = play([
      [100, {}],
      [200, { blinkLeft: 0.9 }],
      [50, {}],
      [200, { blinkLeft: 0.9 }],
      [WINK.cooldownMs + 100, {}],
      [200, { blinkLeft: 0.9 }],
      [100, {}],
    ]);
    expect(quick).toEqual(['wink-left', 'wink-left']);
  });
});

describe('nods', () => {
  it('detects a quick dip of the chin, once per dip', () => {
    const events = play([
      [200, { headNod: 0 }],
      [50, { headNod: -0.6 }],
      [200, { headNod: -0.6 }],
      [200, { headNod: 0 }],
      [50, { headNod: -0.6 }],
      [200, { headNod: 0 }],
    ]);
    expect(events).toEqual(['nod', 'nod']);
  });

  it('ignores slowly looking down', () => {
    const d = new GestureDetector();
    const events: GestureEvent[] = [];
    for (let t = 0; t < 2000; t += 1000 / 60) events.push(...d.update(face({ headNod: -(t / 2000) * 0.8 }), t));
    expect(events).toEqual([]);
    expect(NOD.depth).toBeLessThan(0);
  });

  it('can be reset', () => {
    const d = new GestureDetector();
    play(
      [
        [100, {}],
        [50, { headNod: -0.6 }],
      ],
      d,
    );
    d.reset();
    expect(
      play(
        [
          [100, {}],
          [50, { headNod: -0.6 }],
          [100, {}],
        ],
        d,
      ),
    ).toEqual(['nod']);
  });
});
