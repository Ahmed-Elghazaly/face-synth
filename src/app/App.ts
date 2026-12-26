/**
 * Wires everything together: the start screen, the face sources, the
 * instrument, the audio engine, the renderers and the controls.
 *
 * Per animation frame:
 *   face source → features → Instrument.step → SynthEngine.update
 *                                            → FaceView / PitchRoll / Panel
 */

import { CameraSource } from '../face/CameraSource';
import { DemoPerformer } from '../face/DemoPerformer';
import { MediaPipeTracker } from '../face/MediaPipeTracker';
import { PuppetFace } from '../face/PuppetFace';
import type { FaceSample, FaceSource } from '../face/types';
import { getPatch, PATCHES } from '../mapping/patches';
import { formatNote, noteLabel } from '../music/notes';
import { FaceView } from '../render/FaceView';
import { hueForMidi } from '../render/fit';
import { PitchRoll } from '../render/PitchRoll';
import { Recorder } from '../synth/Recorder';
import { SynthEngine } from '../synth/SynthEngine';
import { blendVowel } from '../synth/vowels';
import { byId, el } from '../ui/dom';
import { Panel } from '../ui/Panel';
import { Toasts } from '../ui/Toasts';
import { cameraProblem, detectCapabilities, readEnvironment, type Capabilities } from './capabilities';
import { detectHostDownloads, saveFile } from './downloads';
import { describeCameraError } from './errors';
import { recordingFilename } from './filenames';
import { Instrument, type InstrumentFrame } from './Instrument';
import { loadSettings, saveSettings, type Settings } from './settings';

type Mode = 'start' | 'loading' | 'playing';
type SourceKind = FaceSource['kind'];

/** A read-only snapshot for automated browser tests. */
export interface DebugSnapshot {
  readonly mode: Mode;
  readonly source: SourceKind | null;
  readonly present: boolean;
  readonly note: string;
  readonly volume: number;
  readonly octave: number;
  readonly patch: string;
  readonly delegate: string | null;
  readonly calibrating: boolean;
  readonly features: Readonly<Record<string, number>>;
  /** RMS of the synth's output over the last analyser window. */
  readonly outputRms: number;
}

export class App {
  private readonly caps: Capabilities = detectCapabilities(readEnvironment());
  private settings: Settings = loadSettings(safeStorage());
  private readonly instrument: Instrument;
  private readonly toasts = new Toasts();
  private readonly faceView = new FaceView(byId('face-canvas', HTMLCanvasElement));
  private readonly roll = new PitchRoll(byId('roll-canvas', HTMLCanvasElement));
  private readonly panel: Panel;
  private readonly root = byId('app');
  private readonly video = byId('video', HTMLVideoElement);
  private readonly waveform = new Float32Array(1024);

  private mode: Mode = 'start';
  private source: FaceSource | null = null;
  private tracker: MediaPipeTracker | null = null;
  private engine: SynthEngine | null = null;
  private recorder: Recorder | null = null;
  private lastFrame: InstrumentFrame | null = null;
  private lastSample: FaceSample | null = null;
  private frameCount = 0;
  private octaveFlashUntil = 0;

  constructor() {
    const patch = getPatch(this.settings.patchId);
    this.instrument = new Instrument(patch);
    if (this.settings.routes) this.instrument.setRoutes(this.settings.routes);
    this.instrument.setTuning({
      ...(this.settings.scale ? { scale: this.settings.scale } : {}),
      ...(this.settings.root !== null ? { root: this.settings.root } : {}),
      ...(this.settings.snap !== null ? { snap: this.settings.snap } : {}),
    });

    this.panel = new Panel({
      onConnect: (target, source) => {
        this.instrument.connect(target, source);
        this.persist({ routes: this.instrument.routes });
        this.syncControls();
      },
      onResetRoutes: () => {
        this.instrument.setRoutes(this.instrument.patch.routes);
        this.persist({ routes: null });
        this.syncControls();
      },
      onTuning: (tuning) => {
        this.instrument.setTuning(tuning);
        this.persist({
          scale: this.instrument.tuning.scale,
          root: this.instrument.tuning.root,
          snap: this.instrument.tuning.snap,
        });
        this.afterTuningChange();
      },
      onDrums: (on) => {
        this.instrument.setDrums(on);
      },
      onShowVideo: (on) => {
        this.persist({ showVideo: on });
      },
    });

    this.buildPresets();
    this.bindStartScreen();
    this.bindDock();
    this.bindPanelTabs();
    this.bindKeyboard();
    this.bindPointer();
    this.syncControls();
    this.exposeDebug();
    detectHostDownloads();

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.engine?.hush();
    });
    requestAnimationFrame(this.tick);
  }

  // ---------------------------------------------------------------------------
  // Start-up and sources

  private bindStartScreen(): void {
    const problem = __CAMERA_INCLUDED__
      ? cameraProblem(this.caps.camera)
      : 'This preview has no camera mode: framed pages like this one can’t use the camera. The demo and puppet below play the same synth; see the project’s README to run it with your face.';
    const note = byId('camera-note');
    if (problem) {
      note.textContent = problem;
      note.hidden = false;
      byId('btn-camera', HTMLButtonElement).disabled = true;
      byId('src-camera', HTMLButtonElement).disabled = true;
    } else if (!this.caps.webAssembly) {
      note.textContent = "This browser can't run the face tracker (no WebAssembly). Try the demo or puppet mode.";
      note.hidden = false;
      byId('btn-camera', HTMLButtonElement).disabled = true;
    }
    if (!this.caps.webAudio) {
      note.textContent = "This browser has no Web Audio, so Facetone can't make sound here.";
      note.hidden = false;
    }
    byId('btn-camera').addEventListener('click', () => void this.use('camera'));
    byId('btn-demo').addEventListener('click', () => void this.use('demo'));
    byId('btn-puppet').addEventListener('click', () => void this.use('puppet'));
  }

  private async use(kind: SourceKind): Promise<void> {
    if (this.mode === 'loading') return;
    this.ensureAudio();
    this.source?.dispose();
    this.source = null;
    this.roll.clear();
    this.instrument.resetOctave();

    if (kind === 'camera') {
      this.setMode('loading');
      try {
        this.tracker ??= await MediaPipeTracker.create(new URL(import.meta.env.BASE_URL, document.baseURI), (l, t) => {
          this.showLoading(l, t);
        });
        byId('loading-text').textContent = 'Starting the camera…';
        const camera = await CameraSource.start(this.video, this.tracker);
        camera.calibrate(performance.now());
        this.source = camera;
      } catch (error) {
        const { title, detail } = describeCameraError(error);
        this.setMode('start');
        const note = byId('camera-note');
        note.textContent = `${title}. ${detail}`;
        note.hidden = false;
        return;
      }
    } else if (kind === 'demo') {
      // The demo song is written for the Talk box preset.
      this.selectPatch('talkbox');
      const demo = new DemoPerformer();
      demo.setLanes(this.instrument.notes.length);
      this.source = demo;
    } else {
      const puppet = new PuppetFace(this.instrument.notes.length);
      this.source = puppet;
      this.toasts.show('Press and drag on the face, or hold Space and use the arrow keys.', 6);
    }
    this.root.dataset.source = kind;
    for (const k of ['camera', 'demo', 'puppet'] as const) {
      byId(`src-${k}`).setAttribute('aria-pressed', String(k === kind));
    }
    byId('btn-calibrate').hidden = kind !== 'camera';
    byId('caption').hidden = kind !== 'demo';
    this.setMode('playing');
  }

  private ensureAudio(): void {
    if (!this.caps.webAudio) return;
    if (!this.engine) {
      const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      const Ctor = w.AudioContext ?? w.webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor({ latencyHint: 'interactive' });
      this.engine = new SynthEngine(ctx);
      this.engine.setPatch(this.instrument.patch);
      this.recorder = new Recorder(this.engine.stream, this.caps.recording === 'video' ? this.faceView.canvas : null);
    }
    void this.engine.context.resume();
  }

  private showLoading(loaded: number, total: number): void {
    const mb = (n: number) => (n / 1e6).toFixed(1);
    byId('loading-text').textContent = total
      ? `Loading the face model… ${mb(loaded)} of ${mb(total)} MB`
      : `Loading the face model… ${mb(loaded)} MB`;
    byId('loading-bar').style.width = total ? `${Math.round((loaded / total) * 100)}%` : '50%';
  }

  private setMode(mode: Mode): void {
    this.mode = mode;
    this.root.dataset.mode = mode;
    byId('start').hidden = mode !== 'start';
    byId('loading').hidden = mode !== 'loading';
  }

  // ---------------------------------------------------------------------------
  // Presets and settings

  private buildPresets(): void {
    const nav = byId('presets');
    PATCHES.forEach((patch, i) => {
      const button = el('button', patch.name, 'chip');
      button.type = 'button';
      button.dataset.patch = patch.id;
      button.title = `${patch.blurb} (${i + 1})`;
      button.addEventListener('click', () => {
        this.selectPatch(patch.id);
      });
      nav.append(button);
    });
  }

  private selectPatch(id: string): void {
    const patch = getPatch(id);
    if (patch.id === this.instrument.patch.id) return;
    this.instrument.setPatch(patch);
    this.engine?.setPatch(patch);
    this.persist({ patchId: patch.id, routes: null, scale: null, root: null, snap: null });
    this.afterTuningChange();
    this.syncControls();
  }

  private afterTuningChange(): void {
    const lanes = this.instrument.notes.length;
    if (this.source instanceof DemoPerformer || this.source instanceof PuppetFace) this.source.setLanes(lanes);
    this.roll.clear();
    this.syncControls();
  }

  private syncControls(): void {
    const i = this.instrument;
    this.panel.sync(i.routes, i.tuning, i.drumsOn, this.settings.showVideo);
    for (const chip of byId('presets').querySelectorAll<HTMLButtonElement>('.chip')) {
      chip.setAttribute('aria-pressed', String(chip.dataset.patch === i.patch.id));
    }
  }

  private persist(change: Partial<Settings>): void {
    this.settings = { ...this.settings, ...change, patchId: change.patchId ?? this.instrument.patch.id };
    saveSettings(safeStorage(), this.settings);
  }

  // ---------------------------------------------------------------------------
  // Controls

  private bindDock(): void {
    for (const k of ['camera', 'demo', 'puppet'] as const) {
      byId(`src-${k}`).addEventListener('click', () => void this.use(k));
    }
    byId('btn-calibrate').addEventListener('click', () => {
      this.recalibrate();
    });
    const record = byId('btn-record', HTMLButtonElement);
    if (this.caps.recording === 'none') {
      record.disabled = true;
      record.title = "This browser can't record";
    }
    record.addEventListener('click', () => void this.toggleRecording());
    const panelButton = byId('btn-panel');
    panelButton.addEventListener('click', () => {
      const open = this.root.classList.toggle('panel-open');
      panelButton.setAttribute('aria-expanded', String(open));
    });
    const help = byId('help', HTMLDialogElement);
    byId('btn-help').addEventListener('click', () => {
      help.showModal();
    });
  }

  private bindPanelTabs(): void {
    const tabs = ['face', 'bay', 'sound'] as const;
    for (const t of tabs) {
      byId(`tab-${t}`).addEventListener('click', () => {
        for (const other of tabs) {
          byId(`tab-${other}`).setAttribute('aria-selected', String(other === t));
          byId(`pane-${other}`).hidden = other !== t;
        }
      });
    }
  }

  private bindKeyboard(): void {
    const handle = (e: KeyboardEvent, down: boolean) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, select, textarea, dialog')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (this.source instanceof PuppetFace && this.source.key(e.key, down, performance.now())) {
        e.preventDefault();
        return;
      }
      if (!down || e.repeat) return;
      const key = e.key.toLowerCase();
      const index = Number(key) - 1;
      if (Number.isInteger(index) && index >= 0 && index < PATCHES.length) this.selectPatch(PATCHES[index]!.id);
      else if (key === 'c') this.recalibrate();
      else if (key === 'r') void this.toggleRecording();
      else if (key === 'v') {
        this.persist({ showVideo: !this.settings.showVideo });
        this.syncControls();
      } else if (key === 'h' || key === '?') byId('help', HTMLDialogElement).showModal();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', (e) => {
      handle(e, true);
    });
    window.addEventListener('keyup', (e) => {
      handle(e, false);
    });
  }

  private bindPointer(): void {
    const canvas = this.faceView.canvas;
    const send = (e: PointerEvent, down: boolean) => {
      if (!(this.source instanceof PuppetFace)) return;
      const rect = canvas.getBoundingClientRect();
      this.source.pointer((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height, down);
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (!(this.source instanceof PuppetFace)) return;
      canvas.setPointerCapture(e.pointerId);
      send(e, true);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (canvas.hasPointerCapture(e.pointerId)) send(e, true);
    });
    const up = (e: PointerEvent) => {
      send(e, false);
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
  }

  private recalibrate(): void {
    if (this.source instanceof CameraSource) {
      this.source.calibrate(performance.now());
      this.toasts.show('Relax your face and look at the screen…', 2.5);
    }
  }

  private async toggleRecording(): Promise<void> {
    const recorder = this.recorder;
    const label = byId('record-label');
    const button = byId('btn-record');
    if (!recorder) {
      this.toasts.show('Start the camera, demo or puppet first, then record.');
      return;
    }
    if (!recorder.recording) {
      try {
        recorder.start();
        button.classList.add('is-recording');
        label.textContent = 'Stop';
      } catch (error) {
        this.toasts.show(error instanceof Error ? error.message : "Couldn't start recording.");
      }
      return;
    }
    const take = await recorder.stop();
    button.classList.remove('is-recording');
    label.textContent = 'Record';
    const name = recordingFilename(this.instrument.patch.name, take.mimeType, new Date());
    const outcome = await saveFile(name, take.blob);
    if (outcome === 'saved') this.toasts.show(`Saved a ${Math.round(take.seconds)}-second take as ${name}.`, 6);
    else if (outcome === 'declined') this.toasts.show('Recording not saved.');
    else this.toasts.show("This page can't save files. Run Facetone on its own to keep recordings.", 6);
  }

  // ---------------------------------------------------------------------------
  // The frame loop

  private readonly tick = (now: number): void => {
    requestAnimationFrame(this.tick);
    if (this.mode !== 'playing' || !this.source) {
      this.drawPreview(now);
      return;
    }
    this.frameCount++;

    const sample = this.source.read(now);
    const frame = this.instrument.step(sample.features, now);
    this.lastSample = sample;
    this.lastFrame = frame;

    if (this.engine) {
      this.engine.update(frame.params, frame.midi);
      if (frame.drum) this.engine.hit();
      this.engine.waveform(this.waveform);
    }
    for (const e of frame.events) {
      if (e === 'wink-left' || e === 'wink-right') this.octaveFlashUntil = now + 900;
    }

    const camera = this.source instanceof CameraSource ? this.source : null;
    const calibrating = camera?.pipeline.calibrator.isCollecting ?? false;
    const hue = hueForMidi(frame.midi);
    this.faceView.draw({
      sample,
      video: camera ? this.video : null,
      showVideo: this.settings.showVideo,
      waveform: this.waveform,
      hue,
      level: frame.params.volume,
      calibration: calibrating && camera ? camera.pipeline.calibrator.progress(now) : null,
      reducedMotion: this.caps.reducedMotion,
    });
    this.roll.push({ t: now / 1000, midi: frame.midi - this.instrument.octave * 12, level: frame.params.volume });
    this.roll.draw(now / 1000, this.instrument.notes, frame.pitch.index);

    // Text and meters don't need 60 updates a second.
    if (this.frameCount % 3 === 0) {
      this.panel.update(sample.features, frame.params);
      this.updateHud(sample, frame, now, camera, calibrating);
    }
  };

  /** Behind the start card, the demo face sings silently, so the page is alive before anyone clicks. */
  private drawPreview(now: number): void {
    if (this.mode !== 'start' || this.caps.reducedMotion) return;
    this.preview ??= new DemoPerformer();
    const sample = this.preview.read(now);
    const t = now / 1000;
    // A soft, slowly breathing ring stands in for the waveform.
    for (let i = 0; i < this.waveform.length; i++) this.waveform[i] = 0.35 * Math.sin(i * 0.05 + t * 2) * Math.sin(t);
    this.faceView.draw({
      sample,
      video: null,
      showVideo: false,
      waveform: this.waveform,
      hue: (t * 20) % 360,
      level: sample.features.mouthOpen * 0.5,
      calibration: null,
      reducedMotion: false,
    });
  }
  private preview: DemoPerformer | null = null;

  private updateHud(
    sample: FaceSample,
    frame: InstrumentFrame,
    now: number,
    camera: CameraSource | null,
    calibrating: boolean,
  ): void {
    const status = byId('status');
    let text = '';
    if (camera && !sample.present) text = 'Looking for your face… make sure it is lit and in view.';
    else if (calibrating) text = 'Hold still with a relaxed face for a moment…';
    if (status.textContent !== text) status.textContent = text;

    const sounding = frame.params.volume > 0.02;
    const label = noteLabel(frame.midi);
    byId('note-name').textContent = label.name;
    const cents = byId('note-cents');
    cents.textContent = Math.abs(label.cents) < 5 ? '' : `${label.cents > 0 ? '+' : '−'}${Math.abs(label.cents)}¢`;
    byId('note-hud').classList.toggle('is-sounding', sounding);
    const vowelOn = this.instrument.patch.talk > 0;
    byId('note-vowel').textContent = vowelOn
      ? `“${blendVowel(frame.params.vowelOpen, frame.params.vowelFront).nearest.symbol}”`
      : '';
    const octave = this.instrument.octave;
    const octaveLabel = byId('note-octave');
    octaveLabel.textContent = octave === 0 ? '' : `octave ${octave > 0 ? '+' : '−'}${Math.abs(octave)}`;
    octaveLabel.classList.toggle('flash', now < this.octaveFlashUntil);

    if (this.source instanceof DemoPerformer) {
      const caption = byId('caption');
      const line = this.source.caption(now);
      if (caption.textContent !== line) caption.textContent = line;
    }
    const perf = byId('perf');
    perf.hidden = !camera;
    if (camera) perf.textContent = `${Math.round(camera.fps)} fps · ${camera.delegate}`;
  }

  private exposeDebug(): void {
    const snapshot = (): DebugSnapshot => ({
      mode: this.mode,
      source: this.source?.kind ?? null,
      present: this.lastSample?.present ?? false,
      note: this.lastFrame ? formatNote(this.lastFrame.midi) : '',
      volume: this.lastFrame?.params.volume ?? 0,
      octave: this.instrument.octave,
      patch: this.instrument.patch.id,
      delegate: this.tracker?.delegate ?? null,
      calibrating: this.source instanceof CameraSource && this.source.pipeline.calibrator.isCollecting,
      features: { ...(this.lastSample?.features ?? {}) },
      outputRms: Math.sqrt(this.waveform.reduce((sum, v) => sum + v * v, 0) / this.waveform.length),
    });
    Object.defineProperty(window, '__facetone', { value: { snapshot }, configurable: true });
  }
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
