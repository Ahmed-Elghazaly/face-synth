/**
 * A virtual performer that plays {@link DEMO_SCORE} by moving a face, not by
 * sending notes. It produces the same feature stream a camera would, so the
 * demo exercises the whole instrument: the patch bay, the pitch quantizer,
 * gestures (its winks and nods are detected like yours) and the renderer.
 *
 * It is a pure function of time, which keeps it deterministic and testable.
 */

import { drawnFace } from './contours';
import { DEMO_BPM, DEMO_LANES, DEMO_SCORE, type ScoreSection, type VowelShape } from './demoScore';
import { neutralFeatures, type FaceFeatures, type FaceSample, type FaceSource } from './types';

interface TimedNote {
  readonly start: number;
  readonly end: number;
  readonly note: number | null;
  /** Lane held during this event (rests hold the previous note's lane). */
  readonly lane: number;
  readonly vowel: VowelShape;
  readonly bright: boolean;
  readonly vibrato: boolean;
  /** Mouth closes at the end of this event. */
  readonly release: boolean;
  readonly section: number;
}

interface Timeline {
  readonly notes: readonly TimedNote[];
  readonly beats: readonly number[];
  readonly winks: readonly { time: number; eye: 'left' | 'right' }[];
  readonly sections: readonly { start: number; caption: string }[];
  readonly duration: number;
}

const VOWEL_LIPS: Readonly<Record<VowelShape, { smile: number; pucker: number }>> = {
  a: { smile: 0.1, pucker: 0 },
  e: { smile: 0.55, pucker: 0 },
  i: { smile: 0.95, pucker: 0 },
  o: { smile: 0, pucker: 0.5 },
  u: { smile: 0, pucker: 0.9 },
};

export const WINK_SECONDS = 0.26;
const LEAD = 0.05;
const TRANSITION = 0.1;

export function buildTimeline(score: readonly ScoreSection[] = DEMO_SCORE, bpm = DEMO_BPM): Timeline {
  const beat = 60 / bpm;
  const notes: TimedNote[] = [];
  const beats: number[] = [];
  const winks: { time: number; eye: 'left' | 'right' }[] = [];
  const sections: { start: number; caption: string }[] = [];
  let t = 0;
  let lane = score.flatMap((s) => s.notes).find((x) => x.note !== null)?.note ?? 0;
  score.forEach((section, si) => {
    sections.push({ start: t, caption: section.caption });
    if (section.winkBefore) winks.push({ time: t, eye: section.winkBefore });
    if (section.nods) {
      const total = section.notes.reduce((sum, x) => sum + x.beats, 0);
      for (let b = 0; b < total; b++) beats.push(t + b * beat);
    }
    section.notes.forEach((x, i) => {
      const next = section.notes[i + 1] ?? score[si + 1]?.notes[0];
      const start = t;
      t += x.beats * beat;
      if (x.note !== null) lane = x.note;
      notes.push({
        start,
        end: t,
        note: x.note,
        lane,
        vowel: x.vowel ?? 'a',
        bright: x.bright ?? false,
        vibrato: x.vibrato ?? false,
        release: x.detached === true || !next || next.note === null || next.note === x.note,
        section: si,
      });
    });
  });
  // A breath before the loop restarts.
  return { notes, beats, winks, sections, duration: t + 1.5 };
}

const smoothstep = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

export class DemoPerformer implements FaceSource {
  readonly kind = 'demo';
  readonly timeline = buildTimeline();
  private startMs: number | null = null;

  constructor(private lanes = DEMO_LANES) {}

  /** Tell the performer how many pitch lanes the current patch has. */
  setLanes(lanes: number): void {
    this.lanes = Math.max(2, lanes);
  }

  /** Seconds into the loop for a clock reading. */
  loopTime(nowMs: number): number {
    this.startMs ??= nowMs;
    return (
      ((((nowMs - this.startMs) / 1000) % this.timeline.duration) + this.timeline.duration) % this.timeline.duration
    );
  }

  /** The note event at loop time `t` (the last one if past the end). */
  noteAt(t: number): TimedNote {
    const { notes } = this.timeline;
    for (const note of notes) if (t < note.end) return note;
    return notes[notes.length - 1]!;
  }

  /** Head tilt (-1..1) that centres the performer on lane `lane`. */
  tiltFor(lane: number): number {
    const clamped = Math.min(this.lanes - 1, Math.max(0, lane));
    return (clamped / (this.lanes - 1)) * 2 - 1;
  }

  caption(nowMs: number): string {
    const t = this.loopTime(nowMs);
    let caption = this.timeline.sections[0]?.caption ?? '';
    for (const s of this.timeline.sections) if (t >= s.start) caption = s.caption;
    return caption;
  }

  /** The face at loop time `t` seconds. */
  featuresAt(t: number): FaceFeatures {
    const f = neutralFeatures();
    const { notes } = this.timeline;

    // Pose and lips move slightly ahead of the beat, the way a singer prepares.
    const ahead = this.noteAt(t + LEAD);
    const aheadIndex = notes.indexOf(ahead);
    const before = notes[aheadIndex - 1] ?? ahead;
    const blend = smoothstep((t + LEAD - ahead.start) / TRANSITION);
    const lerp = (a: number, b: number) => a + (b - a) * blend;

    f.headTilt = lerp(this.tiltFor(before.lane), this.tiltFor(ahead.lane));
    const lipsFrom = VOWEL_LIPS[before.vowel];
    const lipsTo = VOWEL_LIPS[ahead.vowel];
    f.smile = lerp(lipsFrom.smile, lipsTo.smile);
    f.pucker = lerp(lipsFrom.pucker, lipsTo.pucker);
    f.browRaise = lerp(before.bright ? 0.85 : 0.25, ahead.bright ? 0.85 : 0.25);

    // The mouth follows the beat exactly: open on the note, close on rests and detached notes.
    const now = this.noteAt(t);
    if (now.note !== null) {
      const local = t - now.start;
      const attack = smoothstep(local / 0.05);
      const release = now.release ? smoothstep((now.end - t) / 0.08) : 1;
      const level = (now.bright ? 0.85 : 0.72) - 0.08 * smoothstep(local / 0.6);
      f.mouthOpen = level * attack * release;
      if (now.vibrato)
        f.pucker = Math.min(1, f.pucker + 0.6 * smoothstep((local - (now.end - now.start) * 0.35) / 0.3));
    }

    // A slow sway pans the voice around the stereo field.
    f.headTurn = 0.4 * Math.sin((2 * Math.PI * t) / 9);
    f.headNod = 0.04 * Math.sin((2 * Math.PI * t) / 3.1);
    for (const b of this.timeline.beats) {
      const d = t - b;
      if (d >= -0.07 && d < 0.25) {
        // Quick dip down, slower return: fast enough for the nod detector.
        f.headNod = d < 0 ? -0.65 * smoothstep((d + 0.07) / 0.07) : -0.65 * (1 - smoothstep(d / 0.25));
      }
    }

    let winking = false;
    for (const w of this.timeline.winks) {
      if (t >= w.time - WINK_SECONDS && t < w.time) {
        winking = true;
        if (w.eye === 'left') f.blinkLeft = 0.92;
        else f.blinkRight = 0.92;
        f.smile = Math.max(f.smile, 0.3);
      }
    }
    // Natural blinks every ~4 s, skipped mid-wink.
    if (!winking && t % 4.1 < 0.12) {
      f.blinkLeft = 0.95;
      f.blinkRight = 0.95;
    }
    return f;
  }

  read(nowMs: number): FaceSample {
    const features = this.featuresAt(this.loopTime(nowMs));
    return { present: true, features, contours: drawnFace(features), frameAspect: 1 };
  }

  dispose(): void {
    this.startMs = null;
  }
}
