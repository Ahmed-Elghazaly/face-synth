# Architecture

Facetone is a single-page app with no framework and no server. Everything below runs in the browser tab.

## The frame loop

Once a source is chosen, `App` runs one `requestAnimationFrame` loop. Every frame:

```
FaceSource.read(now)                       camera, demo performer or puppet
   │  FaceSample { present, features, contours, frameAspect }
   ▼
Instrument.step(features, now)             pure: no browser APIs
   ├─ GestureDetector.update               winks → octave, nods → drum
   ├─ applyRoutes(features, routes, base)  the patch bay
   └─ PitchQuantizer.update(params.pitch)  lanes, hysteresis, snap
   │  InstrumentFrame { params, pitch, midi, events, drum }
   ▼
SynthEngine.update(params, midi)           Web Audio graph
FaceView.draw / PitchRoll.draw             Canvas 2D
Panel.update                               DOM meters (every 3rd frame)
```

The important boundary is between the browser and everything else. `FaceSource`, `Instrument`, the mapping layer and the music layer take plain numbers and return plain numbers, so they are tested in Node without a browser, a camera or an audio device. The browser-only classes (`CameraSource`, `MediaPipeTracker`, `SynthEngine`, `Recorder`, `FaceView`, `PitchRoll`, the UI) are thin and are exercised by the Playwright tests instead.

## Modules

| Folder         | Responsibility                                                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/face/`    | Everything about faces: the shared types, MediaPipe wrapper, blendshape recipes, head pose, calibration, 1€ filter, gestures, outlines, demo and puppet. |
| `src/music/`   | Note names and conversions, scales in cents, the pitch quantizer.                                                                                        |
| `src/mapping/` | Synth controls and their units, patch-bay routes, the five presets.                                                                                      |
| `src/synth/`   | The Web Audio graph, vowel formants, reverb impulse and drive curve, the recorder.                                                                       |
| `src/render/`  | The face view (outlines, camera image, waveform halo) and the scrolling piano roll.                                                                      |
| `src/app/`     | Start-up, the `Instrument` core, capability detection, error messages, settings, file names.                                                             |
| `src/ui/`      | DOM helpers, the side panel (meters, patch bay, tuning), toasts.                                                                                         |

## One vocabulary for every source

The camera, the demo and the puppet all implement `FaceSource` and all produce the same `FaceFeatures`: eight expressions (0..1) and three head angles (-1..1, centred on your calibrated neutral). Nothing downstream knows which source is playing. That is why the demo is a real test of the instrument: its winks are detected by the same `GestureDetector`, its head tilt goes through the same quantizer, and `tests/demo.test.ts` checks that every note of the score comes out in tune.

The camera path has more to do before it reaches that vocabulary:

```
<video> ──▶ MediaPipeTracker.detect ──▶ blendshapes ──▶ expressionsFromBlendshapes ─┐
                                   ├──▶ 4×4 matrix ──▶ poseFromMatrix ──────────────┤ RawFace
                                   └──▶ 478 landmarks ──▶ contoursFromLandmarks      ▼
                                                                    FacePipeline: Calibrator → 1€ filters
```

See [FACE-TRACKING.md](FACE-TRACKING.md) for the details of each step.

## Loading and bundles

- The first page load is about 23 kB of gzipped JavaScript. The MediaPipe API (about 50 kB gzipped) is a separate chunk, imported only when you press **Use my camera**.
- The face model (3.7 MB) and WebAssembly runtime (13.8 MB, 3.9 MB gzipped) are served from the app's own origin by a small Vite plugin in `vite.config.ts`, which reads them from `node_modules` (runtime) and `models/` (model). The model is fetched with a streaming reader so the loading screen can show real progress.
- The tracker tries the GPU delegate first and falls back to CPU; the HUD shows which one is running and the tracking frame rate.

## Two builds

| Build            | Command                  | Contents                                                                                                                                                                                                     |
| ---------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full app         | `npm run build`          | Everything, minified, with source maps. Use on localhost, GitHub Pages or any https host.                                                                                                                    |
| Artifact preview | `npm run build:artifact` | Relative paths, unminified, **no binary files**. Vite aliases swap MediaPipe and the font for stubs and `__CAMERA_INCLUDED__` is false, so the camera button explains itself and the demo and puppet remain. |

The preview exists because sandboxed frames (such as a Claude artifact) don't grant camera access, so shipping 18 MB of tracker there would be dead weight.

## State and persistence

`Instrument` owns the musical state (patch, routes, tuning, octave, drums). `App` owns the session state (mode, source, engine, recorder) and persists the preferences in `Settings` (preset, custom routes, tuning, camera image on/off) to `localStorage`. `parseSettings` validates every field on the way back in, so a stale or hand-edited value falls back to the default instead of breaking start-up.

## Error handling

- `detectCapabilities` runs once at start-up and explains, before any click, if the camera can't work: insecure page, embedded frame that forbids it, or no `getUserMedia`. The demo and puppet stay available.
- `describeCameraError` turns `getUserMedia` and tracker failures into a title and a next step (permission refused, no camera, camera busy).
- When the camera loses your face, `FacePipeline.release` lets expressions relax to zero over about 120 ms (so a held note fades rather than sticks) while the head pose holds (so the pitch doesn't jump).
- When the tab is hidden the voice is hushed.
