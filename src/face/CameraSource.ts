/**
 * The real thing: the front camera, MediaPipe, and the calibrated pipeline.
 */

import { expressionsFromBlendshapes } from './blendshapes';
import type { RawFace } from './calibration';
import { contoursFromLandmarks } from './contours';
import type { MediaPipeTracker } from './MediaPipeTracker';
import { FacePipeline } from './pipeline';
import { poseFromMatrix } from './pose';
import type { FaceContours, FaceSample, FaceSource } from './types';

/** How long to hold a relaxed face for calibration. */
export const CALIBRATION_MS = 2000;

export class CameraSource implements FaceSource {
  readonly kind = 'camera';
  readonly pipeline = new FacePipeline();
  private lastVideoTime = -1;
  private lastSample: FaceSample;
  private lastReadMs = 0;
  private framesThisSecond = 0;
  private fpsWindowStart = 0;
  /** Tracker frames per second over the last second. */
  fps = 0;

  private constructor(
    readonly video: HTMLVideoElement,
    private readonly stream: MediaStream,
    private readonly tracker: MediaPipeTracker,
  ) {
    this.lastSample = { present: false, features: this.pipeline.latest, contours: null, frameAspect: 4 / 3 };
  }

  /** Ask for the camera and start the video. Throws the browser's error if refused. */
  static async start(video: HTMLVideoElement, tracker: MediaPipeTracker): Promise<CameraSource> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    });
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    return new CameraSource(video, stream, tracker);
  }

  get delegate(): string {
    return this.tracker.delegate;
  }

  /** Start (or restart) calibration: hold a relaxed face for {@link CALIBRATION_MS}. */
  calibrate(nowMs: number): void {
    this.pipeline.calibrator.begin(nowMs, CALIBRATION_MS);
  }

  read(nowMs: number): FaceSample {
    const dt = this.lastReadMs ? nowMs - this.lastReadMs : 16;
    this.lastReadMs = nowMs;
    // Only run the model when the camera has delivered a new frame.
    if (this.video.readyState < 2 || this.video.currentTime === this.lastVideoTime) return this.lastSample;
    this.lastVideoTime = this.video.currentTime;
    this.countFrame(nowMs);

    const aspect = this.video.videoWidth / (this.video.videoHeight || 1) || 4 / 3;
    const result = this.tracker.detect(this.video, nowMs);
    if (!result) {
      this.lastSample = { present: false, features: this.pipeline.release(dt), contours: null, frameAspect: aspect };
      return this.lastSample;
    }
    const raw: RawFace = {
      expressions: expressionsFromBlendshapes(result.blendshapes),
      pose: result.matrix ? poseFromMatrix(result.matrix) : { roll: 0, yaw: 0, pitch: 0 },
    };
    const contours: FaceContours = contoursFromLandmarks(result.landmarks);
    this.lastSample = { present: true, features: this.pipeline.process(raw, nowMs), contours, frameAspect: aspect };
    return this.lastSample;
  }

  private countFrame(nowMs: number): void {
    this.framesThisSecond++;
    if (nowMs - this.fpsWindowStart >= 1000) {
      this.fps = (this.framesThisSecond * 1000) / (nowMs - this.fpsWindowStart || 1);
      this.framesThisSecond = 0;
      this.fpsWindowStart = nowMs;
    }
  }

  dispose(): void {
    for (const track of this.stream.getTracks()) track.stop();
    this.video.srcObject = null;
    // The tracker is owned by the app and reused if the camera starts again.
  }
}
