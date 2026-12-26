/**
 * Records a performance: the face canvas as video plus the synth's output,
 * entirely in the browser with MediaRecorder. Falls back to audio only where
 * canvas capture isn't available.
 */

import { pickMimeType } from '../app/filenames';

export interface Recording {
  readonly blob: Blob;
  readonly mimeType: string;
  readonly seconds: number;
}

export class Recorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private canvasStream: MediaStream | null = null;

  constructor(
    private readonly audio: MediaStream,
    private readonly canvas: HTMLCanvasElement | null,
  ) {}

  get recording(): boolean {
    return this.recorder?.state === 'recording';
  }

  /** Start recording. Throws if the browser can't record any supported format. */
  start(): void {
    if (this.recording) return;
    const canCapture = this.canvas !== null && typeof this.canvas.captureStream === 'function';
    const mimeType =
      pickMimeType((t) => MediaRecorder.isTypeSupported(t), canCapture) ??
      pickMimeType((t) => MediaRecorder.isTypeSupported(t), false);
    if (!mimeType) throw new Error("This browser can't record audio or video.");
    const video = mimeType.startsWith('video/');
    const tracks = [...this.audio.getAudioTracks()];
    if (video && this.canvas) {
      this.canvasStream = this.canvas.captureStream(30);
      tracks.unshift(...this.canvasStream.getVideoTracks());
    }
    this.chunks = [];
    this.recorder = new MediaRecorder(new MediaStream(tracks), {
      mimeType,
      audioBitsPerSecond: 160_000,
      videoBitsPerSecond: 4_000_000,
    });
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.recorder.start(250);
    this.startedAt = performance.now();
  }

  /** Stop and return what was recorded. */
  stop(): Promise<Recording> {
    const recorder = this.recorder;
    if (!recorder || recorder.state === 'inactive') return Promise.reject(new Error('Not recording'));
    return new Promise((resolve) => {
      recorder.onstop = () => {
        const mimeType = recorder.mimeType;
        for (const track of this.canvasStream?.getTracks() ?? []) track.stop();
        this.canvasStream = null;
        this.recorder = null;
        resolve({
          blob: new Blob(this.chunks, { type: mimeType }),
          mimeType,
          seconds: (performance.now() - this.startedAt) / 1000,
        });
      };
      recorder.stop();
    });
  }
}
