/**
 * The side panel: live face meters, the patch bay and the sound settings.
 * Built once from data, then updated in place every frame (only text and
 * bar widths change, so no layout thrash).
 */

import { FEATURES, isPoseFeature, type FaceFeatures, type FeatureName } from '../face/types';
import { PARAM_INFO, PARAMS, type ParamName, type ParamValues } from '../mapping/params';
import { SOURCE_LABELS, SOURCES, type Route, type SourceName } from '../mapping/routes';
import { pitchClassName } from '../music/notes';
import { SCALES, type ScaleId } from '../music/scales';
import type { Tuning } from '../app/Instrument';
import { byId, el, option } from './dom';

const FEATURE_LABELS: Readonly<Record<FeatureName, string>> = {
  ...(SOURCE_LABELS as Record<Exclude<SourceName, 'lipShape'>, string>),
  blinkLeft: 'Left eye shut',
  blinkRight: 'Right eye shut',
};

export interface PanelHandlers {
  onConnect(target: ParamName, source: SourceName | null): void;
  onResetRoutes(): void;
  onTuning(tuning: Partial<Tuning>): void;
  onDrums(on: boolean): void;
  onShowVideo(on: boolean): void;
}

interface Meter {
  readonly fill: HTMLElement;
  readonly value: HTMLElement;
  readonly bipolar: boolean;
}

export class Panel {
  private readonly faceMeters = new Map<FeatureName, Meter>();
  private readonly paramMeters = new Map<ParamName, Meter>();
  private readonly selects = new Map<ParamName, HTMLSelectElement>();
  private readonly scaleSelect = byId('scale', HTMLSelectElement);
  private readonly rootSelect = byId('root', HTMLSelectElement);
  private readonly snapInput = byId('snap', HTMLInputElement);
  private readonly snapValue = byId('snap-value');
  private readonly drumsInput = byId('drums', HTMLInputElement);
  private readonly videoInput = byId('show-video', HTMLInputElement);
  private readonly scaleBlurb = byId('scale-blurb');

  constructor(handlers: PanelHandlers) {
    const faceList = byId('face-meters');
    for (const f of FEATURES) {
      const row = el('li', undefined, 'meter-row');
      const { meter, element } = makeMeter(isPoseFeature(f));
      row.append(el('span', FEATURE_LABELS[f], 'meter-label'), element, meter.value);
      faceList.append(row);
      this.faceMeters.set(f, meter);
    }

    const bay = byId('patch-bay');
    for (const p of PARAMS) {
      const row = el('li', undefined, 'bay-row');
      const label = el('label', PARAM_INFO[p].label, 'bay-label');
      label.htmlFor = `route-${p}`;
      label.title = PARAM_INFO[p].hint;
      const select = el('select', undefined, 'bay-select');
      select.id = `route-${p}`;
      select.append(option('', '—'));
      for (const s of SOURCES) select.append(option(s, SOURCE_LABELS[s]));
      select.addEventListener('change', () => {
        handlers.onConnect(p, select.value === '' ? null : (select.value as SourceName));
      });
      const { meter, element } = makeMeter(false);
      row.append(label, select, element, meter.value);
      bay.append(row);
      this.selects.set(p, select);
      this.paramMeters.set(p, meter);
    }
    byId('reset-routes').addEventListener('click', () => {
      handlers.onResetRoutes();
    });

    for (const s of SCALES) this.scaleSelect.append(option(s.id, s.name));
    for (let midi = 36; midi <= 60; midi++) {
      this.rootSelect.append(option(String(midi), `${pitchClassName(midi)}${Math.floor(midi / 12) - 1}`));
    }
    this.scaleSelect.addEventListener('change', () => {
      handlers.onTuning({ scale: this.scaleSelect.value as ScaleId });
    });
    this.rootSelect.addEventListener('change', () => {
      handlers.onTuning({ root: Number(this.rootSelect.value) });
    });
    this.snapInput.addEventListener('input', () => {
      handlers.onTuning({ snap: Number(this.snapInput.value) / 100 });
    });
    this.drumsInput.addEventListener('change', () => {
      handlers.onDrums(this.drumsInput.checked);
    });
    this.videoInput.addEventListener('change', () => {
      handlers.onShowVideo(this.videoInput.checked);
    });
  }

  /** Reflect the instrument's settings in the controls (after a preset change, say). */
  sync(routes: readonly Route[], tuning: Tuning, drums: boolean, showVideo: boolean): void {
    for (const p of PARAMS) {
      const route = routes.find((r) => r.target === p);
      const select = this.selects.get(p)!;
      select.value = route?.source ?? '';
      select.closest('li')?.classList.toggle('is-patched', route !== undefined);
    }
    this.scaleSelect.value = tuning.scale;
    this.rootSelect.value = String(tuning.root);
    this.snapInput.value = String(Math.round(tuning.snap * 100));
    this.snapValue.textContent = snapLabel(tuning.snap);
    this.drumsInput.checked = drums;
    this.videoInput.checked = showVideo;
    this.scaleBlurb.textContent = SCALES.find((s) => s.id === tuning.scale)?.blurb ?? '';
  }

  /** Per-frame update of every meter. */
  update(features: FaceFeatures, params: ParamValues): void {
    for (const [f, meter] of this.faceMeters)
      setMeter(meter, features[f], meter.bipolar ? signed(features[f]) : pct(features[f]));
    for (const [p, meter] of this.paramMeters) setMeter(meter, params[p], PARAM_INFO[p].format(params[p]));
  }
}

export function snapLabel(snap: number): string {
  if (snap < 0.15) return 'Glide';
  if (snap > 0.85) return 'Locked';
  return 'Lean';
}

function makeMeter(bipolar: boolean): { meter: Meter; element: HTMLElement } {
  const track = el('span', undefined, bipolar ? 'meter bipolar' : 'meter');
  const fill = el('span', undefined, 'meter-fill');
  track.append(fill);
  track.setAttribute('aria-hidden', 'true');
  return { meter: { fill, value: el('span', '', 'meter-value'), bipolar }, element: track };
}

function setMeter(meter: Meter, v: number, text: string): void {
  if (meter.bipolar) {
    const c = Math.max(-1, Math.min(1, v));
    meter.fill.style.left = `${50 + Math.min(0, c) * 50}%`;
    meter.fill.style.width = `${Math.abs(c) * 50}%`;
  } else {
    meter.fill.style.width = `${Math.max(0, Math.min(1, v)) * 100}%`;
  }
  if (meter.value.textContent !== text) meter.value.textContent = text;
}

function pct(v: number): string {
  return `${Math.round(Math.max(0, Math.min(1, v)) * 100)}`;
}

function signed(v: number): string {
  const n = Math.round(v * 100);
  return n > 0 ? `+${n}` : `${n}`;
}
