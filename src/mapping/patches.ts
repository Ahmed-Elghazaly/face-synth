/**
 * Presets: a sound (oscillators, filter character, effects) plus a set of
 * patch cables and a scale. Each one is a different instrument played with
 * the same face.
 */

import type { ScaleId } from '../music/scales';
import { defaultParams, type ParamValues } from './params';
import type { Route } from './routes';

export type Wave = 'sine' | 'triangle' | 'sawtooth' | 'square';

export interface Patch {
  readonly id: string;
  readonly name: string;
  readonly blurb: string;
  readonly wave: Wave;
  /** Sine one octave down, 0..1. */
  readonly sub: number;
  /** Breath noise mixed into the voice, 0..1. */
  readonly breath: number;
  /** How much of the voice goes through the vowel formants, 0..1. */
  readonly talk: number;
  /** Seconds to slide between pitches. */
  readonly glide: number;
  /** 0 = continuous pitch, 1 = locked to the scale. */
  readonly snap: number;
  readonly vibratoRate: number;
  readonly scale: ScaleId;
  /** Lowest note, MIDI. */
  readonly root: number;
  readonly octaves: number;
  /** Level of a soft drone on the root and fifth, 0..1. */
  readonly drone: number;
  /** Interval above the root for the second drone note, in semitones. */
  readonly droneInterval: number;
  /** Whether nodding plays a drum. */
  readonly nodDrums: boolean;
  /** Delay time in seconds. */
  readonly echoTime: number;
  /** Fixed values for controls with no cable. */
  readonly base: ParamValues;
  readonly routes: readonly Route[];
}

const r = (
  source: Route['source'],
  target: Route['target'],
  min = 0,
  max = 1,
  curve: Route['curve'] = 'linear',
): Route => ({ source, target, min, max, curve });

export const PATCHES: readonly Patch[] = [
  {
    id: 'talkbox',
    name: 'Talk box',
    blurb: 'Your mouth shapes the vowels, so the synth sings "ah", "ee" and "oo" with you.',
    wave: 'sawtooth',
    sub: 0.35,
    breath: 0.04,
    talk: 0.9,
    glide: 0.05,
    snap: 0.85,
    vibratoRate: 5.6,
    scale: 'majorPentatonic',
    root: 48,
    octaves: 2,
    drone: 0.18,
    droneInterval: 7,
    nodDrums: true,
    echoTime: 0.375,
    base: defaultParams({ resonance: 0.25, detune: 0.3, echo: 0.2, space: 0.35, drive: 0.15 }),
    routes: [
      r('headTilt', 'pitch'),
      r('mouthOpen', 'volume', 0, 1, 'smooth'),
      r('browRaise', 'cutoff', 0.42, 1),
      r('mouthOpen', 'vowelOpen', 0.1, 1),
      r('lipShape', 'vowelFront'),
      r('pucker', 'vibrato', 0, 0.8),
      r('headTurn', 'pan'),
    ],
  },
  {
    id: 'theremin',
    name: 'Theremin',
    blurb: 'A pure, gliding tone with no frets. Tilt slowly and find the notes by ear.',
    wave: 'sine',
    sub: 0,
    breath: 0,
    talk: 0,
    glide: 0.12,
    snap: 0.12,
    vibratoRate: 6.2,
    scale: 'chromatic',
    root: 55,
    octaves: 2,
    drone: 0,
    droneInterval: 7,
    nodDrums: false,
    echoTime: 0.45,
    base: defaultParams({ cutoff: 0.75, detune: 0.05, echo: 0.25, drive: 0.05 }),
    routes: [
      r('headTilt', 'pitch'),
      r('mouthOpen', 'volume', 0, 1, 'smooth'),
      r('pucker', 'vibrato', 0.08, 1),
      r('browRaise', 'space', 0.25, 0.95),
      r('headTurn', 'pan'),
    ],
  },
  {
    id: 'acid',
    name: 'Acid squelch',
    blurb: 'A rubbery bass line. Brows sweep the filter, a smile cranks the squelch, nods play the drums.',
    wave: 'square',
    sub: 0.5,
    breath: 0,
    talk: 0,
    glide: 0.03,
    snap: 1,
    vibratoRate: 5,
    scale: 'minorPentatonic',
    root: 40,
    octaves: 2,
    drone: 0,
    droneInterval: 7,
    nodDrums: true,
    echoTime: 0.3,
    base: defaultParams({ detune: 0.15, echo: 0.3, space: 0.15 }),
    routes: [
      r('headTilt', 'pitch'),
      r('mouthOpen', 'volume', 0, 1, 'sqrt'),
      r('browRaise', 'cutoff', 0.12, 0.92, 'square'),
      r('smile', 'resonance', 0.2, 0.95),
      r('browFurrow', 'drive', 0.25, 1),
      r('cheekPuff', 'echo', 0.2, 0.9),
    ],
  },
  {
    id: 'hijaz',
    name: 'Maqam Hijaz',
    blurb: 'Arabic Hijaz on D over a drone. The pitch leans into each note like a ney or a voice.',
    wave: 'triangle',
    sub: 0.15,
    breath: 0.12,
    talk: 0.45,
    glide: 0.09,
    snap: 0.65,
    vibratoRate: 5.2,
    scale: 'hijaz',
    root: 50,
    octaves: 2,
    drone: 0.32,
    droneInterval: 12,
    nodDrums: false,
    echoTime: 0.5,
    base: defaultParams({ cutoff: 0.62, detune: 0.12, echo: 0.18, space: 0.55, vowelOpen: 0.7 }),
    routes: [
      r('headTilt', 'pitch'),
      r('mouthOpen', 'volume', 0, 1, 'smooth'),
      r('pucker', 'vibrato', 0.05, 1),
      r('lipShape', 'vowelFront'),
      r('browRaise', 'cutoff', 0.45, 0.95),
      r('headTurn', 'pan'),
    ],
  },
  {
    id: 'choir',
    name: 'Choir',
    blurb: 'A wide, detuned choir in a big hall. Smile for "ee", purse your lips for "oo".',
    wave: 'sawtooth',
    sub: 0.2,
    breath: 0.08,
    talk: 1,
    glide: 0.1,
    snap: 0.9,
    vibratoRate: 5,
    scale: 'major',
    root: 48,
    octaves: 2,
    drone: 0.22,
    droneInterval: 7,
    nodDrums: false,
    echoTime: 0.6,
    base: defaultParams({ cutoff: 0.7, detune: 0.85, echo: 0.1, space: 0.8, vibrato: 0.15 }),
    routes: [
      r('headTilt', 'pitch'),
      r('mouthOpen', 'volume', 0, 1, 'smooth'),
      r('mouthOpen', 'vowelOpen', 0.15, 1),
      r('lipShape', 'vowelFront'),
      r('browRaise', 'space', 0.55, 1),
      r('headTurn', 'pan'),
    ],
  },
];

export function getPatch(id: string): Patch {
  return PATCHES.find((p) => p.id === id) ?? PATCHES[0]!;
}
