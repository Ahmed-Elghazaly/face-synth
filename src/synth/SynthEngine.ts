/**
 * The Web Audio graph. One monophonic voice, played continuously: the face
 * never "presses a key", it just opens and closes the volume, so the engine
 * keeps its oscillators running and only moves parameters.
 *
 *   osc A ─┐                                ┌─ dry ──────────┐
 *   osc B ─┼─ drive ─ low-pass ─┬───────────┤                ├─ VCA ─ pan ─┬─ dry ────┐
 *   sub   ─┤                    └─ formants ┘ (talk box)     │             ├─ delay ──┼─ limiter ─ out
 *   breath ┘                                                                └─ reverb ─┘
 *   vibrato LFO ──> detune of osc A, osc B, sub          drone + drums ─────────────────┘
 *
 * Every parameter change goes through setTargetAtTime, which glides to the
 * new value with a short time constant. Face tracking updates at 30-60 Hz;
 * without the glide each update would be a step, and steps click.
 */

import type { Patch } from '../mapping/patches';
import {
  cutoffHz,
  detuneCents,
  echoSend,
  panPosition,
  resonanceQ,
  spaceSend,
  vibratoCents,
  volumeGain,
  type ParamValues,
} from '../mapping/params';
import { midiToHz } from '../music/notes';
import { driveCurve, mulberry32, reverbImpulse } from './dsp';
import { blendVowel } from './vowels';

/** Time constant (seconds) for control smoothing. ~3τ to settle. */
const SMOOTH = 0.025;
const DRIVE_STEPS = 16;

export type DrumKind = 'kick' | 'snare';

export class SynthEngine {
  readonly analyser: AnalyserNode;
  /** The finished mix as a MediaStream, for recording. */
  readonly stream: MediaStream;

  private readonly oscA: OscillatorNode;
  private readonly oscB: OscillatorNode;
  private readonly sub: OscillatorNode;
  private readonly subGain: GainNode;
  private readonly breathGain: GainNode;
  private readonly breathFilter: BiquadFilterNode;
  private readonly shaper: WaveShaperNode;
  private readonly filter: BiquadFilterNode;
  private readonly dryVoice: GainNode;
  private readonly formants: { filter: BiquadFilterNode; gain: GainNode }[];
  private readonly formantBus: GainNode;
  private readonly vca: GainNode;
  private readonly panner: StereoPannerNode;
  private readonly lfo: OscillatorNode;
  private readonly lfoDepth: GainNode;
  private readonly echoSendGain: GainNode;
  private readonly delay: DelayNode;
  private readonly reverbSendGain: GainNode;
  private readonly bus: GainNode;
  private readonly droneOscs: OscillatorNode[];
  private readonly droneGain: GainNode;
  private readonly noise: AudioBuffer;
  private readonly master: GainNode;
  private readonly curves = new Map<number, Float32Array<ArrayBuffer>>();
  private driveStep = -1;
  private patch: Patch | null = null;
  private snareNext = false;

  constructor(private readonly ctx: AudioContext) {
    const now = ctx.currentTime;
    const gain = (value: number) => {
      const g = ctx.createGain();
      g.gain.value = value;
      return g;
    };

    this.noise = this.makeNoise(2);

    // --- Sources ---------------------------------------------------------
    this.oscA = ctx.createOscillator();
    this.oscB = ctx.createOscillator();
    this.sub = ctx.createOscillator();
    this.sub.type = 'sine';
    this.subGain = gain(0);
    const oscMix = gain(0.5);
    this.oscA.connect(oscMix);
    this.oscB.connect(oscMix);
    this.sub.connect(this.subGain);

    const breath = ctx.createBufferSource();
    breath.buffer = this.noise;
    breath.loop = true;
    this.breathFilter = ctx.createBiquadFilter();
    this.breathFilter.type = 'bandpass';
    this.breathFilter.Q.value = 0.8;
    this.breathGain = gain(0);
    breath.connect(this.breathFilter).connect(this.breathGain);

    // --- Vibrato ---------------------------------------------------------
    this.lfo = ctx.createOscillator();
    this.lfo.frequency.value = 5.5;
    this.lfoDepth = gain(0);
    this.lfo.connect(this.lfoDepth);
    for (const osc of [this.oscA, this.oscB, this.sub]) this.lfoDepth.connect(osc.detune);

    // --- Tone shaping ----------------------------------------------------
    this.shaper = ctx.createWaveShaper();
    this.shaper.oversample = '2x';
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    for (const node of [oscMix, this.subGain, this.breathGain]) node.connect(this.shaper);
    this.shaper.connect(this.filter);

    // Talk box: a dry path in parallel with three formant band-passes.
    this.dryVoice = gain(1);
    this.formantBus = gain(0);
    this.formants = [0, 1, 2].map(() => {
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      const g = gain(0);
      this.filter.connect(filter).connect(g).connect(this.formantBus);
      return { filter, gain: g };
    });
    this.filter.connect(this.dryVoice);

    this.vca = gain(0);
    this.panner = ctx.createStereoPanner();
    this.dryVoice.connect(this.vca);
    this.formantBus.connect(this.vca);
    this.vca.connect(this.panner);

    // --- Effects ---------------------------------------------------------
    this.bus = gain(1);
    this.panner.connect(this.bus);

    this.echoSendGain = gain(0);
    this.delay = ctx.createDelay(2);
    const feedback = gain(0.38);
    const feedbackTone = ctx.createBiquadFilter();
    feedbackTone.type = 'lowpass';
    feedbackTone.frequency.value = 3200;
    this.panner.connect(this.echoSendGain).connect(this.delay);
    this.delay.connect(feedbackTone).connect(feedback).connect(this.delay);

    this.reverbSendGain = gain(0);
    const reverb = ctx.createConvolver();
    const [left, right] = reverbImpulse(ctx.sampleRate, 2.8);
    const ir = ctx.createBuffer(2, left.length, ctx.sampleRate);
    ir.copyToChannel(left, 0);
    ir.copyToChannel(right, 1);
    reverb.buffer = ir;
    this.panner.connect(this.reverbSendGain).connect(reverb);

    // Drone: two soft triangles on the root and a chosen interval.
    this.droneGain = gain(0);
    const droneTone = ctx.createBiquadFilter();
    droneTone.type = 'lowpass';
    droneTone.frequency.value = 900;
    this.droneOscs = [0, 1].map(() => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.connect(this.droneGain);
      return osc;
    });
    this.droneGain.connect(droneTone);
    droneTone.connect(this.bus);
    droneTone.connect(this.reverbSendGain);

    // --- Output ----------------------------------------------------------
    // A gentle compressor glues the mix; the limiter-ish settings stop a
    // resonant acid squelch from clipping.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 8;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.2;
    this.master = gain(0.9);
    this.bus.connect(limiter);
    this.delay.connect(limiter);
    reverb.connect(limiter);
    limiter.connect(this.master);

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.6;
    this.master.connect(this.analyser);
    this.master.connect(ctx.destination);
    const recordTap = ctx.createMediaStreamDestination();
    this.master.connect(recordTap);
    this.stream = recordTap.stream;

    for (const src of [this.oscA, this.oscB, this.sub, this.lfo, breath, ...this.droneOscs]) src.start(now);
  }

  /** Switch instrument: waveforms, levels and fixed settings. */
  setPatch(patch: Patch): void {
    this.patch = patch;
    const t = this.ctx.currentTime;
    this.oscA.type = patch.wave;
    this.oscB.type = patch.wave;
    this.subGain.gain.setTargetAtTime(patch.sub * 0.6, t, 0.05);
    this.breathGain.gain.setTargetAtTime(patch.breath, t, 0.05);
    this.lfo.frequency.setTargetAtTime(patch.vibratoRate, t, 0.05);
    this.dryVoice.gain.setTargetAtTime(1 - patch.talk * 0.9, t, 0.05);
    // Band-passes throw away most of the energy; make it back up.
    this.formantBus.gain.setTargetAtTime(patch.talk * 3.2, t, 0.05);
    this.delay.delayTime.setTargetAtTime(patch.echoTime, t, 0.05);
    const droneNotes = [patch.root - 12, patch.root - 12 + patch.droneInterval];
    this.droneOscs.forEach((osc, i) => osc.frequency.setTargetAtTime(midiToHz(droneNotes[i]!), t, 0.05));
    this.droneGain.gain.setTargetAtTime(patch.drone * 0.18, t, 0.4);
  }

  /** Apply one frame of controls. `midi` is the pitch to play (fractional allowed). */
  update(params: ParamValues, midi: number): void {
    const t = this.ctx.currentTime;
    const glide = this.patch?.glide ?? 0.05;
    const hz = midiToHz(midi);
    const spread = detuneCents(params.detune) / 2;

    this.oscA.frequency.setTargetAtTime(hz, t, glide / 3);
    this.oscB.frequency.setTargetAtTime(hz, t, glide / 3);
    this.sub.frequency.setTargetAtTime(hz / 2, t, glide / 3);
    this.breathFilter.frequency.setTargetAtTime(hz * 3, t, SMOOTH);
    this.oscA.detune.setTargetAtTime(-spread, t, SMOOTH);
    this.oscB.detune.setTargetAtTime(spread, t, SMOOTH);

    this.vca.gain.setTargetAtTime(volumeGain(params.volume), t, SMOOTH);
    this.filter.frequency.setTargetAtTime(cutoffHz(params.cutoff), t, SMOOTH);
    this.filter.Q.setTargetAtTime(resonanceQ(params.resonance), t, SMOOTH);
    this.lfoDepth.gain.setTargetAtTime(vibratoCents(params.vibrato), t, 0.08);
    this.panner.pan.setTargetAtTime(panPosition(params.pan), t, 0.05);
    this.echoSendGain.gain.setTargetAtTime(echoSend(params.echo), t, 0.05);
    this.reverbSendGain.gain.setTargetAtTime(spaceSend(params.space), t, 0.05);

    const step = Math.round(params.drive * (DRIVE_STEPS - 1));
    if (step !== this.driveStep) {
      this.driveStep = step;
      let curve = this.curves.get(step);
      if (!curve) {
        curve = driveCurve(step / (DRIVE_STEPS - 1));
        this.curves.set(step, curve);
      }
      this.shaper.curve = curve;
    }

    if ((this.patch?.talk ?? 0) > 0) {
      const { formants } = blendVowel(params.vowelOpen, params.vowelFront);
      formants.forEach((f, i) => {
        const node = this.formants[i]!;
        node.filter.frequency.setTargetAtTime(f.freq, t, 0.03);
        node.filter.Q.setTargetAtTime(f.q, t, 0.03);
        node.gain.gain.setTargetAtTime(f.gain, t, 0.03);
      });
    }
  }

  /** Fire a drum hit now. Alternates kick and snare when called with no kind. */
  hit(kind?: DrumKind): void {
    const which = kind ?? (this.snareNext ? 'snare' : 'kick');
    this.snareNext = which === 'kick';
    const t = this.ctx.currentTime + 0.005;
    const out = this.ctx.createGain();
    out.connect(this.bus);
    if (which === 'kick') {
      const osc = this.ctx.createOscillator();
      osc.frequency.setValueAtTime(160, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      out.gain.setValueAtTime(0.9, t);
      out.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      osc.connect(out);
      osc.start(t);
      osc.stop(t + 0.42);
    } else {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noise;
      const band = this.ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1900;
      band.Q.value = 0.7;
      const body = this.ctx.createOscillator();
      body.frequency.setValueAtTime(200, t);
      body.frequency.exponentialRampToValueAtTime(120, t + 0.08);
      const bodyGain = this.ctx.createGain();
      bodyGain.gain.setValueAtTime(0.35, t);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      out.gain.setValueAtTime(0.55, t);
      out.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      noise.connect(band).connect(out);
      body.connect(bodyGain).connect(out);
      noise.start(t, Math.random());
      noise.stop(t + 0.25);
      body.start(t);
      body.stop(t + 0.14);
    }
  }

  /** Fill `out` with the latest output waveform (-1..1). */
  waveform(out: Float32Array<ArrayBuffer>): void {
    this.analyser.getFloatTimeDomainData(out);
  }

  /** Silence the voice immediately (e.g. when the tab is hidden). */
  hush(): void {
    this.vca.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
  }

  get context(): AudioContext {
    return this.ctx;
  }

  private makeNoise(seconds: number): AudioBuffer {
    const buffer = this.ctx.createBuffer(1, Math.round(this.ctx.sampleRate * seconds), this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    const rand = mulberry32(99);
    for (let i = 0; i < data.length; i++) data[i] = rand() * 2 - 1;
    return buffer;
  }
}
