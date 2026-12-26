/**
 * The patch bay: which part of your face moves which synth control.
 *
 * A route is one virtual patch cable: a face feature in, a synth control out,
 * a range and a response curve in between. Like a hardware modular, each
 * control accepts at most one cable while a feature can feed many controls.
 * Controls without a cable sit at the patch's fixed value.
 */

import { FEATURES, isPoseFeature, type FaceFeatures, type FeatureName } from '../face/types';
import { clamp01, PARAMS, type ParamName, type ParamValues } from './params';

/** "lipShape" is derived: 0 = puckered, 0.5 = relaxed, 1 = smiling. Lets one cable sweep vowels. */
export type SourceName = Exclude<FeatureName, 'blinkLeft' | 'blinkRight'> | 'lipShape';

export const SOURCES: readonly SourceName[] = [
  ...FEATURES.filter((f): f is Exclude<FeatureName, 'blinkLeft' | 'blinkRight'> => !f.startsWith('blink')),
  'lipShape',
];

export const SOURCE_LABELS: Readonly<Record<SourceName, string>> = {
  mouthOpen: 'Mouth open',
  browRaise: 'Eyebrows up',
  browFurrow: 'Frown',
  smile: 'Smile',
  pucker: 'Pucker',
  cheekPuff: 'Puffed cheeks',
  headTilt: 'Head tilt',
  headTurn: 'Head turn',
  headNod: 'Head nod',
  lipShape: 'Lip shape',
};

export type Curve = 'linear' | 'smooth' | 'square' | 'sqrt';

export interface Route {
  readonly source: SourceName;
  readonly target: ParamName;
  /** Output when the source is at its low end (0 for expressions, -1 for head angles). */
  readonly min: number;
  /** Output when the source is at its high end. Set min > max to invert. */
  readonly max: number;
  readonly curve: Curve;
}

export const CURVES: Readonly<Record<Curve, (x: number) => number>> = {
  linear: (x) => x,
  /** Smoothstep: gentle at both ends, so small twitches near rest do little. */
  smooth: (x) => x * x * (3 - 2 * x),
  square: (x) => x * x,
  sqrt: (x) => Math.sqrt(x),
};

/** A feature value rescaled to 0..1. Head angles (-1..1) map their centre to 0.5. */
export function sourceValue(features: FaceFeatures, source: SourceName): number {
  if (source === 'lipShape') return clamp01(0.5 + 0.5 * (features.smile - features.pucker));
  const v = features[source];
  return clamp01(isPoseFeature(source) ? (v + 1) / 2 : v);
}

export function routeOutput(route: Route, features: FaceFeatures): number {
  const x = CURVES[route.curve](sourceValue(features, route.source));
  return clamp01(route.min + (route.max - route.min) * x);
}

/** Compute every synth control for one frame. */
export function applyRoutes(features: FaceFeatures, routes: readonly Route[], base: ParamValues): ParamValues {
  const out = { ...base };
  for (const route of routes) out[route.target] = routeOutput(route, features);
  return out;
}

/**
 * Plug `source` into `target`, replacing any cable already there.
 * `source` null unplugs the control. Returns a new route list.
 */
export function patch(routes: readonly Route[], target: ParamName, source: SourceName | null): Route[] {
  const others = routes.filter((r) => r.target !== target);
  if (source === null) return others;
  const existing = routes.find((r) => r.target === target);
  const route: Route = existing
    ? { ...existing, source }
    : { source, target, min: 0, max: 1, curve: target === 'volume' ? 'smooth' : 'linear' };
  // Keep the list in control order so the patch bay renders stably.
  return [...others, route].sort((a, b) => PARAMS.indexOf(a.target) - PARAMS.indexOf(b.target));
}

/** Check a route list for problems; returns human-readable errors (empty when valid). */
export function validateRoutes(routes: readonly Route[]): string[] {
  const errors: string[] = [];
  const seen = new Set<ParamName>();
  for (const r of routes) {
    if (!PARAMS.includes(r.target)) errors.push(`Unknown control "${r.target}"`);
    if (!SOURCES.includes(r.source)) errors.push(`Unknown source "${r.source}"`);
    if (seen.has(r.target)) errors.push(`Two cables into ${r.target}`);
    seen.add(r.target);
    if (!(r.curve in CURVES)) errors.push(`Unknown curve "${r.curve}"`);
    for (const v of [r.min, r.max]) if (!(v >= 0 && v <= 1)) errors.push(`Range for ${r.target} must be within 0..1`);
  }
  return errors;
}
