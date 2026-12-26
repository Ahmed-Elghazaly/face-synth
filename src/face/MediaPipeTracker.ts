/**
 * Thin wrapper around MediaPipe's Face Landmarker: loads the runtime and model
 * from our own origin and turns each video frame into landmarks, blendshape
 * scores and a head transform.
 *
 * Everything runs on this device. The model (3.7 MB) and WebAssembly runtime
 * are served with the app, frames go from the <video> element straight to the
 * GPU (or WASM on CPU), and nothing about the image is sent anywhere.
 */

import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import { scoresFromCategories, type BlendshapeScores } from './blendshapes';
import type { Landmark } from './contours';

export interface TrackerResult {
  readonly landmarks: readonly Landmark[];
  readonly blendshapes: BlendshapeScores;
  /** Column-major 4x4 head transform, or null if the model didn't return one. */
  readonly matrix: readonly number[] | null;
}

export type Delegate = 'GPU' | 'CPU';

/** Progress callback while the model downloads: bytes so far and total (0 if unknown). */
export type LoadProgress = (loaded: number, total: number) => void;

export class MediaPipeTracker {
  private lastTimestamp = -1;

  private constructor(
    private readonly landmarker: FaceLandmarker,
    readonly delegate: Delegate,
  ) {}

  /**
   * Load the tracker. Tries the GPU delegate first (fast, but unavailable on
   * some browsers and drivers) and falls back to CPU.
   * @param baseUrl where `mediapipe/` and `models/` are served (the app's base URL).
   */
  static async create(baseUrl: URL, onProgress?: LoadProgress): Promise<MediaPipeTracker> {
    const [vision, model] = await Promise.all([
      import('@mediapipe/tasks-vision'),
      fetchWithProgress(new URL('models/face_landmarker.task', baseUrl), onProgress),
    ]);
    const fileset = {
      wasmLoaderPath: new URL('mediapipe/vision_wasm_internal.js', baseUrl).href,
      wasmBinaryPath: new URL('mediapipe/vision_wasm_internal.wasm', baseUrl).href,
    };
    let lastError: unknown;
    for (const delegate of ['GPU', 'CPU'] as const) {
      try {
        const landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
          // A fresh copy each try: the runtime may take ownership of the buffer.
          baseOptions: { modelAssetBuffer: model.slice(), delegate },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
        return new MediaPipeTracker(landmarker, delegate);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Could not start the face tracker');
  }

  /** Track one frame. Returns null when no face is visible. */
  detect(video: HTMLVideoElement, timestampMs: number): TrackerResult | null {
    // MediaPipe requires strictly increasing timestamps.
    const ts = Math.max(timestampMs, this.lastTimestamp + 1);
    this.lastTimestamp = ts;
    const result: FaceLandmarkerResult = this.landmarker.detectForVideo(video, ts);
    const landmarks = result.faceLandmarks[0];
    if (!landmarks || landmarks.length === 0) return null;
    return {
      landmarks,
      blendshapes: scoresFromCategories(result.faceBlendshapes[0]?.categories ?? []),
      matrix: result.facialTransformationMatrixes[0]?.data ?? null,
    };
  }

  close(): void {
    this.landmarker.close();
  }
}

async function fetchWithProgress(url: URL, onProgress?: LoadProgress): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load the face model (HTTP ${response.status})`);
  const total = Number(response.headers.get('Content-Length') ?? 0);
  if (!response.body) return new Uint8Array(await response.arrayBuffer());
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress?.(loaded, total);
  }
  const out = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}
