/**
 * Preferences that survive a reload. Stored as JSON in localStorage and
 * validated on the way back in, so a stale or hand-edited value can never
 * break start-up.
 */

import { PATCHES } from '../mapping/patches';
import { validateRoutes, type Route } from '../mapping/routes';
import { SCALES, type ScaleId } from '../music/scales';

export interface Settings {
  readonly patchId: string;
  readonly showVideo: boolean;
  /** Custom patch-bay cables for the patch, or null for the patch's own. */
  readonly routes: readonly Route[] | null;
  readonly scale: ScaleId | null;
  readonly root: number | null;
  readonly snap: number | null;
}

export const DEFAULT_SETTINGS: Settings = {
  patchId: PATCHES[0]!.id,
  showVideo: true,
  routes: null,
  scale: null,
  root: null,
  snap: null,
};

export const STORAGE_KEY = 'facetone:settings:v1';

export function parseSettings(json: string | null): Settings {
  if (!json) return DEFAULT_SETTINGS;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return DEFAULT_SETTINGS;
  }
  if (typeof raw !== 'object' || raw === null) return DEFAULT_SETTINGS;
  const r = raw as Record<string, unknown>;
  const patchId =
    typeof r.patchId === 'string' && PATCHES.some((p) => p.id === r.patchId) ? r.patchId : DEFAULT_SETTINGS.patchId;
  const routes =
    Array.isArray(r.routes) && validateRoutes(r.routes as Route[]).length === 0 ? (r.routes as Route[]) : null;
  const scale = typeof r.scale === 'string' && SCALES.some((s) => s.id === r.scale) ? (r.scale as ScaleId) : null;
  const root = typeof r.root === 'number' && Number.isInteger(r.root) && r.root >= 24 && r.root <= 84 ? r.root : null;
  const snap = typeof r.snap === 'number' && r.snap >= 0 && r.snap <= 1 ? r.snap : null;
  return {
    patchId,
    showVideo: typeof r.showVideo === 'boolean' ? r.showVideo : DEFAULT_SETTINGS.showVideo,
    routes,
    scale,
    root,
    snap,
  };
}

export function loadSettings(storage: Pick<Storage, 'getItem'> | null): Settings {
  try {
    return parseSettings(storage?.getItem(STORAGE_KEY) ?? null);
  } catch {
    // Storage can throw when blocked (private mode, sandboxed frames).
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(storage: Pick<Storage, 'setItem'> | null, settings: Settings): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Not being able to remember preferences is not worth bothering anyone about.
  }
}
