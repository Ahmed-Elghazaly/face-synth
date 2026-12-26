import { describe, expect, it } from 'vitest';
import {
  Calibrator,
  DEAD_ZONE,
  DEFAULT_SPAN,
  deadZone,
  MAX_ANGLE,
  median,
  NEUTRAL_RAW,
  wrapAngle,
  type RawFace,
} from '../src/face/calibration';

const raw = (expr: Partial<RawFace['expressions']> = {}, pose: Partial<RawFace['pose']> = {}): RawFace => ({
  expressions: { ...NEUTRAL_RAW.expressions, ...expr },
  pose: { ...NEUTRAL_RAW.pose, ...pose },
});

function calibrated(neutral: RawFace): Calibrator {
  const c = new Calibrator();
  c.begin(0, 1000);
  for (let t = 0; t <= 1000; t += 50) c.collect(neutral, t);
  return c;
}

describe('median and deadZone', () => {
  it('takes the middle value, robust to outliers', () => {
    expect(median([0.1, 0.12, 0.9, 0.11, 0.1])).toBeCloseTo(0.11);
    expect(median([1, 3])).toBe(2);
    expect(median([])).toBe(0);
  });

  it('zeroes small values and stretches the rest back to full range', () => {
    expect(deadZone(0.05, 0.1)).toBe(0);
    expect(deadZone(1, 0.1)).toBeCloseTo(1);
    expect(deadZone(-0.55, 0.1)).toBeCloseTo(-0.5);
  });

  it('wraps angle differences into -π..π', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(-0.5)).toBeCloseTo(-0.5);
  });
});

describe('Calibrator', () => {
  it('reports progress while collecting and fixes the baseline at the end', () => {
    const c = new Calibrator();
    expect(c.collect(raw(), 0)).toBe(0);
    c.begin(1000, 2000);
    expect(c.isCollecting).toBe(true);
    expect(c.progress(2000)).toBeCloseTo(0.5);
    expect(c.collect(raw({ smile: 0.2 }), 2000)).toBeCloseTo(0.5);
    expect(c.collect(raw({ smile: 0.2 }), 3000)).toBe(1);
    expect(c.isCollecting).toBe(false);
    expect(c.isCalibrated).toBe(true);
    expect(c.progress(5000)).toBe(1);
    expect(c.neutral.expressions.smile).toBeCloseTo(0.2);
  });

  it('measures expressions from your own resting face', () => {
    // This person's resting face reads as a slight smile.
    const c = calibrated(raw({ smile: 0.25 }));
    expect(c.normalize(raw({ smile: 0.25 })).smile).toBe(0);
    const half = c.normalize(raw({ smile: 0.25 + DEFAULT_SPAN.smile / 2 })).smile;
    expect(half).toBeCloseTo((0.5 - DEAD_ZONE) / (1 - DEAD_ZONE));
  });

  it('grows the range to your biggest movement', () => {
    const c = calibrated(raw());
    expect(c.normalize(raw({ mouthOpen: 0.9 })).mouthOpen).toBe(1);
    // After a 0.9 jaw drop, 0.45 is only half way.
    expect(c.normalize(raw({ mouthOpen: 0.45 })).mouthOpen).toBeCloseTo((0.5 - DEAD_ZONE) / (1 - DEAD_ZONE));
  });

  it('measures head angles from your neutral pose and clamps them', () => {
    const c = calibrated(raw({}, { roll: 0.1 }));
    expect(c.normalize(raw({}, { roll: 0.1 })).headTilt).toBe(0);
    expect(c.normalize(raw({}, { roll: 0.1 + MAX_ANGLE.headTilt })).headTilt).toBeCloseTo(1);
    expect(c.normalize(raw({}, { roll: -2 })).headTilt).toBe(-1);
    expect(c.normalize(raw({}, { yaw: MAX_ANGLE.headTurn / 2 })).headTurn).toBeGreaterThan(0.45);
  });

  it('never reports expressions below zero', () => {
    const c = calibrated(raw({ browRaise: 0.3 }));
    expect(c.normalize(raw({ browRaise: 0 })).browRaise).toBe(0);
  });
});
