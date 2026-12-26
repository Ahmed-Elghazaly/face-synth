/**
 * Feature detection, done once at start-up so the start screen can explain
 * up front what will and won't work, instead of failing after a click.
 */

export type CameraSupport =
  /** getUserMedia exists and nothing forbids it. The user may still say no. */
  | 'available'
  /** Served over plain http: browsers only expose the camera on https or localhost. */
  | 'insecure-context'
  /** Embedded in a frame whose permissions policy forbids the camera. */
  | 'blocked-by-embed'
  /** No getUserMedia at all. */
  | 'unsupported';

export interface Capabilities {
  readonly camera: CameraSupport;
  readonly webAudio: boolean;
  readonly webAssembly: boolean;
  /** Recording a video of the performance (canvas capture + MediaRecorder). */
  readonly recording: 'video' | 'audio' | 'none';
  readonly reducedMotion: boolean;
}

/** The slice of the browser environment detection depends on (injectable for tests). */
export interface Environment {
  readonly isSecureContext: boolean;
  readonly hasGetUserMedia: boolean;
  readonly hasAudioContext: boolean;
  readonly hasWebAssembly: boolean;
  readonly hasMediaRecorder: boolean;
  readonly hasCanvasCapture: boolean;
  /** `undefined` when the browser has no permissions-policy API. */
  readonly policyAllowsCamera: boolean | undefined;
  readonly prefersReducedMotion: boolean;
}

export function detectCapabilities(env: Environment): Capabilities {
  return {
    camera: cameraSupport(env),
    webAudio: env.hasAudioContext,
    webAssembly: env.hasWebAssembly,
    recording: !env.hasMediaRecorder ? 'none' : env.hasCanvasCapture ? 'video' : 'audio',
    reducedMotion: env.prefersReducedMotion,
  };
}

function cameraSupport(env: Environment): CameraSupport {
  if (!env.isSecureContext) return 'insecure-context';
  if (!env.hasGetUserMedia) return 'unsupported';
  if (env.policyAllowsCamera === false) return 'blocked-by-embed';
  return 'available';
}

/** Why the camera can't be used, in plain words, or null if it can. */
export function cameraProblem(support: CameraSupport): string | null {
  switch (support) {
    case 'available':
      return null;
    case 'insecure-context':
      return 'Browsers only allow the camera on secure pages (https or localhost). Open this page over https to play with your face.';
    case 'blocked-by-embed':
      return "This page is embedded somewhere that doesn't allow camera access. Open it on its own (see the project's README) to play with your face.";
    case 'unsupported':
      return "This browser can't use a camera from a web page. Try a recent Chrome, Edge, Firefox or Safari.";
  }
}

interface PolicyApi {
  allowsFeature(feature: string): boolean;
}

/** Read the real browser environment. */
export function readEnvironment(win: Window = window): Environment {
  const doc = win.document as Document & { permissionsPolicy?: PolicyApi; featurePolicy?: PolicyApi };
  const policy = doc.permissionsPolicy ?? doc.featurePolicy;
  let policyAllowsCamera: boolean | undefined;
  try {
    policyAllowsCamera = policy?.allowsFeature('camera');
  } catch {
    policyAllowsCamera = undefined;
  }
  // Loosely typed on purpose: the DOM typings promise these exist, but
  // checking whether they really do is the point.
  const loose = win as unknown as {
    isSecureContext?: boolean;
    AudioContext?: unknown;
    webkitAudioContext?: unknown;
    WebAssembly?: unknown;
    MediaRecorder?: unknown;
    HTMLCanvasElement?: { prototype: { captureStream?: unknown } };
    matchMedia?: (query: string) => MediaQueryList;
    navigator: { mediaDevices?: { getUserMedia?: unknown } };
  };
  return {
    isSecureContext: loose.isSecureContext ?? false,
    hasGetUserMedia: typeof loose.navigator.mediaDevices?.getUserMedia === 'function',
    hasAudioContext: typeof loose.AudioContext === 'function' || typeof loose.webkitAudioContext === 'function',
    hasWebAssembly: typeof loose.WebAssembly === 'object',
    hasMediaRecorder: typeof loose.MediaRecorder === 'function',
    hasCanvasCapture: typeof loose.HTMLCanvasElement?.prototype.captureStream === 'function',
    policyAllowsCamera,
    prefersReducedMotion: loose.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  };
}
