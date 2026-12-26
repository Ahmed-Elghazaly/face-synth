import { describe, expect, it } from 'vitest';
import { NEUTRAL_RAW, type RawFace } from '../src/face/calibration';
import { FacePipeline } from '../src/face/pipeline';

const raw = (mouthOpen: number, roll = 0): RawFace => ({
  expressions: { ...NEUTRAL_RAW.expressions, mouthOpen },
  pose: { roll, yaw: 0, pitch: 0 },
});

describe('FacePipeline', () => {
  it('stays silent while calibrating, then follows the face', () => {
    const p = new FacePipeline();
    p.calibrator.begin(0, 500);
    expect(p.process(raw(0.8), 100).mouthOpen).toBe(0);
    for (let t = 0; t <= 500; t += 33) p.process(raw(0.02), t);
    let out = p.latest;
    for (let t = 533; t < 1500; t += 33) out = p.process(raw(0.6), t);
    expect(out.mouthOpen).toBeGreaterThan(0.9);
  });

  it('when the face is lost, lets notes fade but holds the pitch', () => {
    const p = new FacePipeline();
    for (let t = 0; t < 1000; t += 33) p.process(raw(0.5, 0.2), t);
    const before = p.latest;
    let out = before;
    for (let i = 0; i < 20; i++) out = p.release(33);
    expect(out.mouthOpen).toBeLessThan(before.mouthOpen * 0.01);
    expect(out.headTilt).toBeCloseTo(before.headTilt);
  });
});
