import { describe, expect, it } from 'vitest';
import { cameraProblem, detectCapabilities, readEnvironment, type Environment } from '../src/app/capabilities';
import { describeCameraError } from '../src/app/errors';
import { extensionFor, pickMimeType, recordingFilename } from '../src/app/filenames';
import { DEFAULT_SETTINGS, loadSettings, parseSettings, saveSettings, STORAGE_KEY } from '../src/app/settings';
import { fitFrame, hueForMidi, risingZeroCrossing } from '../src/render/fit';

const env: Environment = {
  isSecureContext: true,
  hasGetUserMedia: true,
  hasAudioContext: true,
  hasWebAssembly: true,
  hasMediaRecorder: true,
  hasCanvasCapture: true,
  policyAllowsCamera: undefined,
  prefersReducedMotion: false,
};

describe('capabilities', () => {
  it('detects when the camera can and cannot be used', () => {
    expect(detectCapabilities(env).camera).toBe('available');
    expect(detectCapabilities({ ...env, isSecureContext: false }).camera).toBe('insecure-context');
    expect(detectCapabilities({ ...env, hasGetUserMedia: false }).camera).toBe('unsupported');
    expect(detectCapabilities({ ...env, policyAllowsCamera: false }).camera).toBe('blocked-by-embed');
  });

  it('picks the best recording mode', () => {
    expect(detectCapabilities(env).recording).toBe('video');
    expect(detectCapabilities({ ...env, hasCanvasCapture: false }).recording).toBe('audio');
    expect(detectCapabilities({ ...env, hasMediaRecorder: false }).recording).toBe('none');
  });

  it('explains every camera problem in words', () => {
    expect(cameraProblem('available')).toBeNull();
    for (const s of ['insecure-context', 'blocked-by-embed', 'unsupported'] as const) {
      expect(cameraProblem(s)).toMatch(/camera/i);
    }
  });
});

describe('readEnvironment', () => {
  const fakeWindow = (overrides: Record<string, unknown>, policy?: () => boolean) =>
    ({
      isSecureContext: true,
      AudioContext: function AudioContext() {},
      WebAssembly: {},
      MediaRecorder: function MediaRecorder() {},
      HTMLCanvasElement: { prototype: { captureStream() {} } },
      matchMedia: () => ({ matches: true }),
      navigator: { mediaDevices: { getUserMedia() {} } },
      document: policy ? { permissionsPolicy: { allowsFeature: policy } } : {},
      ...overrides,
    }) as unknown as Window;

  it('reads what the browser offers', () => {
    const e = readEnvironment(fakeWindow({}, () => false));
    expect(e).toMatchObject({
      isSecureContext: true,
      hasGetUserMedia: true,
      hasWebAssembly: true,
      hasCanvasCapture: true,
    });
    expect(e.policyAllowsCamera).toBe(false);
    expect(e.prefersReducedMotion).toBe(true);
    expect(detectCapabilities(e).camera).toBe('blocked-by-embed');
  });

  it('copes with old or locked-down browsers', () => {
    const e = readEnvironment(
      fakeWindow({ isSecureContext: undefined, AudioContext: undefined, navigator: {}, matchMedia: undefined }, () => {
        throw new Error('nope');
      }),
    );
    expect(e.isSecureContext).toBe(false);
    expect(e.hasGetUserMedia).toBe(false);
    expect(e.hasAudioContext).toBe(false);
    expect(e.policyAllowsCamera).toBeUndefined();
    expect(e.prefersReducedMotion).toBe(false);
  });
});

describe('describeCameraError', () => {
  it('turns browser errors into actionable messages', () => {
    const err = (name: string) => Object.assign(new Error('x'), { name });
    expect(describeCameraError(err('NotAllowedError')).title).toMatch(/refused/);
    expect(describeCameraError(err('NotFoundError')).title).toMatch(/No camera/);
    expect(describeCameraError(err('NotReadableError')).title).toMatch(/busy/);
    expect(describeCameraError({ name: 'SecurityError' }).title).toMatch(/refused/);
    expect(describeCameraError(new Error('GPU lost')).detail).toBe('GPU lost');
    expect(describeCameraError('???').title).toMatch(/Couldn't start/);
  });
});

describe('recording file names', () => {
  it('names takes after the patch and time', () => {
    const name = recordingFilename('Maqam Hijaz', 'video/webm;codecs=vp9,opus', new Date(2026, 11, 20, 3, 4, 5));
    expect(name).toBe('facetone-maqam-hijaz-2026-12-20-030405.webm');
    expect(recordingFilename('!!!', 'video/mp4', new Date(2026, 0, 1))).toMatch(/^facetone-take-.*\.mp4$/);
  });

  it('maps MIME types to extensions', () => {
    expect(extensionFor('audio/mp4')).toBe('m4a');
    expect(extensionFor('audio/ogg;codecs=opus')).toBe('ogg');
    expect(extensionFor('audio/webm;codecs=opus')).toBe('weba');
    expect(extensionFor('')).toBe('webm');
  });

  it('picks the first format the browser supports', () => {
    expect(pickMimeType((t) => t === 'video/mp4', true)).toBe('video/mp4');
    expect(pickMimeType((t) => t.startsWith('audio/mp4'), false)).toBe('audio/mp4');
    expect(pickMimeType(() => false, true)).toBeNull();
  });
});

describe('settings', () => {
  it('round-trips through storage', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    };
    const custom = {
      ...DEFAULT_SETTINGS,
      patchId: 'acid',
      showVideo: false,
      scale: 'blues' as const,
      root: 45,
      snap: 0.5,
    };
    saveSettings(storage, custom);
    expect(store.has(STORAGE_KEY)).toBe(true);
    expect(loadSettings(storage)).toEqual(custom);
  });

  it('rejects anything malformed, field by field', () => {
    expect(parseSettings('{oops')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('42')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    const parsed = parseSettings(
      JSON.stringify({ patchId: 'nope', showVideo: 'yes', scale: 'x', root: 200, snap: 3, routes: [{ source: 'x' }] }),
    );
    expect(parsed).toEqual(DEFAULT_SETTINGS);
    const routes = [{ source: 'smile', target: 'space', min: 0, max: 1, curve: 'linear' }];
    expect(parseSettings(JSON.stringify({ routes })).routes).toEqual(routes);
  });

  it('survives storage that throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(loadSettings(broken)).toEqual(DEFAULT_SETTINGS);
    expect(() => {
      saveSettings(broken, DEFAULT_SETTINGS);
    }).not.toThrow();
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('render helpers', () => {
  it('covers or contains a frame in a box', () => {
    expect(fitFrame(100, 100, 2, 'cover')).toEqual({ x: -50, y: 0, width: 200, height: 100 });
    expect(fitFrame(100, 100, 2, 'contain')).toEqual({ x: 0, y: 25, width: 100, height: 50 });
    expect(fitFrame(100, 200, 1, 'cover').height).toBe(200);
  });

  it('colours pitches by pitch class', () => {
    expect(hueForMidi(60)).toBe(hueForMidi(72));
    expect(hueForMidi(61)).not.toBe(hueForMidi(60));
  });

  it('finds the oscilloscope trigger point', () => {
    expect(risingZeroCrossing([0.5, 0.2, -0.3, -0.1, 0.4, 0.6], 6)).toBe(4);
    expect(risingZeroCrossing([0.1, 0.2], 2)).toBe(0);
  });
});
