/**
 * The instrument's brain, free of browser APIs: one face frame in, one frame
 * of synth controls out. It owns the patch, the patch-bay routes, the scale
 * and the octave, and turns gestures into musical actions.
 *
 * The app calls {@link Instrument.step} once per animation frame and hands
 * the result to the audio engine and the renderers.
 */

import { GestureDetector, type GestureEvent } from '../face/gestures';
import type { FaceFeatures } from '../face/types';
import type { Patch } from '../mapping/patches';
import type { ParamValues } from '../mapping/params';
import { applyRoutes, patch as patchRoute, type Route, type SourceName } from '../mapping/routes';
import type { ParamName } from '../mapping/params';
import { DEFAULT_HYSTERESIS, PitchQuantizer, type PitchReading } from '../music/quantize';
import { getScale, scaleNotes, type ScaleId } from '../music/scales';

export const OCTAVE_RANGE = { min: -2, max: 2 } as const;

export interface InstrumentFrame {
  readonly params: ParamValues;
  readonly pitch: PitchReading;
  /** The pitch to play, octave shift included. */
  readonly midi: number;
  readonly events: readonly GestureEvent[];
  /** True when a nod should play a drum on this frame. */
  readonly drum: boolean;
}

export interface Tuning {
  readonly scale: ScaleId;
  readonly root: number;
  readonly snap: number;
}

export class Instrument {
  private current: Patch;
  private routeList: Route[];
  private tuningState: Tuning;
  private octaveShift = 0;
  private drums: boolean;
  private readonly gestures = new GestureDetector();
  private readonly quantizer: PitchQuantizer;

  constructor(patch: Patch) {
    this.current = patch;
    this.routeList = [...patch.routes];
    this.tuningState = { scale: patch.scale, root: patch.root, snap: patch.snap };
    this.drums = patch.nodDrums;
    this.quantizer = new PitchQuantizer({ notes: this.buildNotes(), snap: patch.snap, hysteresis: DEFAULT_HYSTERESIS });
  }

  get patch(): Patch {
    return this.current;
  }

  get routes(): readonly Route[] {
    return this.routeList;
  }

  get tuning(): Tuning {
    return this.tuningState;
  }

  get octave(): number {
    return this.octaveShift;
  }

  get drumsOn(): boolean {
    return this.drums;
  }

  /** The playable notes (before octave shift), lowest first. */
  get notes(): readonly number[] {
    return this.quantizer.notes;
  }

  /** Switch preset: resets routes, tuning and the drum setting to the patch's own. */
  setPatch(patch: Patch): void {
    this.current = patch;
    this.routeList = [...patch.routes];
    this.drums = patch.nodDrums;
    this.setTuning({ scale: patch.scale, root: patch.root, snap: patch.snap });
  }

  setTuning(tuning: Partial<Tuning>): void {
    this.tuningState = { ...this.tuningState, ...tuning };
    this.quantizer.configure({ notes: this.buildNotes(), snap: this.tuningState.snap });
  }

  /** Plug a face feature into a control (null unplugs it). */
  connect(target: ParamName, source: SourceName | null): void {
    this.routeList = patchRoute(this.routeList, target, source);
  }

  setRoutes(routes: readonly Route[]): void {
    this.routeList = [...routes];
  }

  setDrums(on: boolean): void {
    this.drums = on;
  }

  /** Shift by `delta` octaves within {@link OCTAVE_RANGE}; returns the new shift. */
  shiftOctave(delta: number): number {
    this.octaveShift = Math.min(OCTAVE_RANGE.max, Math.max(OCTAVE_RANGE.min, this.octaveShift + delta));
    return this.octaveShift;
  }

  resetOctave(): void {
    this.octaveShift = 0;
  }

  /** Process one frame of face features. */
  step(features: FaceFeatures, nowMs: number): InstrumentFrame {
    const events = this.gestures.update(features, nowMs);
    for (const e of events) {
      if (e === 'wink-left') this.shiftOctave(-1);
      if (e === 'wink-right') this.shiftOctave(1);
    }
    const params = applyRoutes(features, this.routeList, this.current.base);
    const pitch = this.quantizer.update(params.pitch);
    return {
      params,
      pitch,
      midi: pitch.midi + this.octaveShift * 12,
      events,
      drum: this.drums && events.includes('nod'),
    };
  }

  private buildNotes(): number[] {
    return scaleNotes(getScale(this.tuningState.scale), this.tuningState.root, this.current.octaves);
  }
}
