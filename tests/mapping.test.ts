import { describe, expect, it } from 'vitest';
import {
  cutoffHz,
  defaultParams,
  formatHz,
  PARAM_INFO,
  PARAMS,
  panPosition,
  resonanceQ,
  volumeGain,
} from '../src/mapping/params';
import { getPatch, PATCHES } from '../src/mapping/patches';
import { applyRoutes, CURVES, patch, routeOutput, sourceValue, SOURCES, validateRoutes } from '../src/mapping/routes';
import type { Route } from '../src/mapping/routes';
import { face } from './helpers';

describe('params', () => {
  it('maps 0..1 to sensible physical ranges', () => {
    expect(cutoffHz(0)).toBeCloseTo(90);
    expect(cutoffHz(1)).toBeCloseTo(14000);
    // Exponential: the midpoint is the geometric mean.
    expect(cutoffHz(0.5)).toBeCloseTo(Math.sqrt(90 * 14000));
    expect(resonanceQ(0)).toBeCloseTo(0.7);
    expect(volumeGain(0)).toBe(0);
    expect(panPosition(0.5)).toBeCloseTo(0);
    expect(panPosition(0)).toBeLessThan(-0.8);
  });

  it('formats every parameter in real units', () => {
    for (const p of PARAMS) expect(PARAM_INFO[p].format(0.5)).toMatch(/\S/);
    expect(PARAM_INFO.pan.format(0.5)).toBe('centre');
    expect(PARAM_INFO.pan.format(1)).toBe('85% R');
    expect(PARAM_INFO.pan.format(0)).toBe('85% L');
    expect(formatHz(440)).toBe('440 Hz');
    expect(formatHz(1500)).toBe('1.5 kHz');
    expect(formatHz(12000)).toBe('12 kHz');
  });

  it('fills defaults and clamps overrides', () => {
    const p = defaultParams({ cutoff: 4, echo: Number.NaN });
    expect(p.cutoff).toBe(1);
    expect(p.echo).toBe(0);
    expect(p.volume).toBe(0);
  });
});

describe('routes', () => {
  it('rescales head angles to 0..1 around the centre', () => {
    expect(sourceValue(face({ headTilt: 0 }), 'headTilt')).toBe(0.5);
    expect(sourceValue(face({ headTilt: -1 }), 'headTilt')).toBe(0);
    expect(sourceValue(face({ mouthOpen: 0.3 }), 'mouthOpen')).toBe(0.3);
  });

  it('derives lip shape from smile and pucker', () => {
    expect(sourceValue(face(), 'lipShape')).toBe(0.5);
    expect(sourceValue(face({ smile: 1 }), 'lipShape')).toBe(1);
    expect(sourceValue(face({ pucker: 1 }), 'lipShape')).toBe(0);
  });

  it('does not offer blinks as cable sources (they are gestures)', () => {
    expect(SOURCES).not.toContain('blinkLeft');
    expect(SOURCES).toContain('lipShape');
  });

  it('applies range and curve, and inverts when min > max', () => {
    const r: Route = { source: 'browRaise', target: 'cutoff', min: 0.2, max: 0.8, curve: 'linear' };
    expect(routeOutput(r, face({ browRaise: 0.5 }))).toBeCloseTo(0.5);
    expect(routeOutput({ ...r, min: 1, max: 0 }, face({ browRaise: 0.25 }))).toBeCloseTo(0.75);
    expect(CURVES.smooth(0.5)).toBeCloseTo(0.5);
    expect(CURVES.smooth(0.1)).toBeLessThan(0.1);
    expect(CURVES.square(0.5)).toBe(0.25);
    expect(CURVES.sqrt(0.25)).toBe(0.5);
  });

  it('leaves unrouted controls at the base value', () => {
    const base = defaultParams({ space: 0.4 });
    const out = applyRoutes(
      face({ mouthOpen: 1 }),
      [{ source: 'mouthOpen', target: 'volume', min: 0, max: 1, curve: 'linear' }],
      base,
    );
    expect(out.volume).toBe(1);
    expect(out.space).toBe(0.4);
  });

  it('allows one cable per control, and keeps cables in control order', () => {
    let routes = patch([], 'space', 'browRaise');
    routes = patch(routes, 'pitch', 'headTilt');
    routes = patch(routes, 'space', 'smile');
    expect(routes.map((r) => `${r.target}<-${r.source}`)).toEqual(['pitch<-headTilt', 'space<-smile']);
    expect(patch(routes, 'space', null).map((r) => r.target)).toEqual(['pitch']);
    expect(patch([], 'volume', 'mouthOpen')[0]!.curve).toBe('smooth');
  });

  it('reports invalid route lists', () => {
    const bad = [
      { source: 'nose', target: 'warp', min: -1, max: 2, curve: 'zigzag' },
      { source: 'smile', target: 'pitch', min: 0, max: 1, curve: 'linear' },
      { source: 'smile', target: 'pitch', min: 0, max: 1, curve: 'linear' },
    ] as unknown as Route[];
    const errors = validateRoutes(bad);
    expect(errors.join('\n')).toMatch(/Unknown control/);
    expect(errors.join('\n')).toMatch(/Unknown source/);
    expect(errors.join('\n')).toMatch(/Two cables into pitch/);
    expect(errors.join('\n')).toMatch(/Unknown curve/);
    expect(errors.join('\n')).toMatch(/within 0..1/);
  });
});

describe('patches', () => {
  it('are all valid and playable', () => {
    const ids = new Set<string>();
    for (const p of PATCHES) {
      expect(validateRoutes(p.routes), p.id).toEqual([]);
      expect(
        p.routes.some((r) => r.target === 'pitch'),
        `${p.id} has pitch`,
      ).toBe(true);
      expect(
        p.routes.some((r) => r.target === 'volume'),
        `${p.id} has volume`,
      ).toBe(true);
      expect(p.octaves).toBeGreaterThanOrEqual(1);
      expect(ids.has(p.id)).toBe(false);
      ids.add(p.id);
    }
  });

  it('falls back to the first patch for an unknown id', () => {
    expect(getPatch('missing').id).toBe(PATCHES[0]!.id);
    expect(getPatch('acid').name).toBe('Acid squelch');
  });
});
