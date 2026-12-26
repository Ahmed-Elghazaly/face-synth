# Facetone

**A pocket synthesizer you play with your face.** Tilt your head to pick the note, open your mouth to sing, raise your eyebrows to brighten the tone, smile for "ee" and pucker for "oo". Wink to change octave. Nod to play the drums.

![Facetone playing its demo song: a neon face singing, the note A4, and a piano roll of the melody](docs/images/hero.jpg)

The face tracking runs entirely in your browser with MediaPipe. No video or images leave your device; a strict Content-Security-Policy even blocks the usage metrics the tracking library would otherwise send ([details](docs/PRIVACY.md)).

|                                                                                        |                                                                  |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| ![Phone: the demo, and the Tuning panel](docs/images/phone.jpg)                        | ![Puppet mode in the Maqam Hijaz preset](docs/images/puppet.jpg) |
| ![The patch bay, showing which feature drives each control](docs/images/patch-bay.jpg) | ![How to play](docs/images/help.jpg)                             |

**Try it:** [live site](https://ahmed-elghazaly.github.io/face-synth/) · run it locally (below) · or deploy your own copy to GitHub Pages with the included workflow. The live site works on a phone too, camera included.

---

## Contents

- [What you can do](#what-you-can-do)
- [How to play](#how-to-play)
- [Quick start](#quick-start)
- [Playing with the real camera](#playing-with-the-real-camera)
- [How it works, in one minute](#how-it-works-in-one-minute)
- [Engineering highlights](#engineering-highlights)
- [Tech stack and why](#tech-stack-and-why)
- [Project layout](#project-layout)
- [Scripts](#scripts)
- [Testing](#testing)
- [Browser support and graceful failure](#browser-support-and-graceful-failure)
- [Accessibility](#accessibility)
- [Performance](#performance)
- [Privacy](#privacy)
- [Limitations and ideas](#limitations-and-ideas)
- [Licence](#licence)

Deep dives: [Architecture](docs/ARCHITECTURE.md) · [Face tracking](docs/FACE-TRACKING.md) · [Sound](docs/SOUND.md) · [Privacy](docs/PRIVACY.md)

---

## What you can do

- **Play with your face.** Eleven features are tracked live: mouth openness, brow raise, frown, smile, pucker, puffed cheeks, each eye, and head tilt, turn and nod.
- **Five instruments** with different wiring: a **Talk box** that sings vowels with your mouth, a gliding **Theremin**, an **Acid squelch** bass with drums on nods, **Maqam Hijaz** over a drone, and a wide **Choir**.
- **A patch bay.** Rewire any face feature to any of twelve controls (pitch, volume, brightness, resonance, two vowel axes, vibrato, drive, pan, detune, echo, space). Your wiring is remembered.
- **Real tuning.** Nine scales, including quarter-tone **maqam Rast**, any root from C2 to C4, and a snapping control that slides from theremin glide to locked-to-the-scale.
- **Gestures.** Wink left or right to drop or climb an octave; nod to play alternating kick and snare.
- **See what you play.** Neon outlines of your face, a ring around your head drawn from the synth's own waveform, the note name with cents, the vowel you're singing, and a scrolling piano roll.
- **Record a video** of your performance (face view plus sound) straight from the browser.
- **No camera? No problem.** Watch a virtual face perform an original song with captions explaining each control, or play the face like a puppet with your mouse, finger or keyboard.

## How to play

| Do this             | In the Talk box preset it...                |
| ------------------- | ------------------------------------------- |
| Tilt your head      | picks the note: left is low, right is high  |
| Open your mouth     | sings: wider is louder and a more open "ah" |
| Raise your eyebrows | brightens the tone                          |
| Smile / pucker      | "ee" / "oo"; puckering also adds vibrato    |
| Turn your head      | pans left and right                         |
| Wink left / right   | octave down / up                            |
| Nod                 | plays a drum                                |

Other presets wire things differently; the **Patch bay** tab shows and changes the wiring. Start with your face relaxed: the first two seconds calibrate to _your_ neutral face. Press **Recalibrate** or `C` any time.

Keyboard: `1`–`5` presets, `C` recalibrate, `R` record, `V` camera image on/off, `H` help. In puppet mode: hold `Space` (or press and drag) to sing, `←` `→` change note, `↑` `↓` eyebrows, `E` `O` `F` smile, pucker, frown, `Q` `P` wink left and right, `N` nod.

## Quick start

Requirements: Node.js 20.19 or newer (22 recommended, see `.nvmrc`), and a webcam for the camera mode.

```bash
npm install
npm run dev
```

Open the printed `http://localhost:5173` address and press **Use my camera**. Browsers only allow the camera on `localhost` or `https://` pages.

## Playing with the real camera

- **On your computer:** `npm run dev` (or `npm run build && npm run preview`) and open the localhost address.
- **On your phone:** the camera needs https, so the easiest route is GitHub Pages. Push the repository to GitHub, and `.github/workflows/pages.yml` builds it on every push to `main` and publishes it to the `gh-pages` branch, which GitHub Pages serves. Any other static https host works too: serve the `dist/` folder.
- **Inside a frame** (for example an embedded preview): the page needs `allow="camera"` on its `<iframe>`. Without it, the start screen says so and offers the demo and puppet instead.

The preview build (`npm run build:artifact`) has no camera mode at all, because the sandboxed frames it's made for don't grant camera access; see [Two builds](docs/ARCHITECTURE.md#two-builds).

## How it works, in one minute

```
camera ─▶ MediaPipe Face Landmarker ─▶ blendshapes + head matrix + 478-point mesh
       ─▶ calibrate to your neutral face ─▶ 1€ filter ─▶ 11 features
       ─▶ gestures (winks, nods) and the patch bay ─▶ 12 synth controls
       ─▶ pitch quantizer (lanes, hysteresis, snap) ─▶ Web Audio voice ─▶ speakers
                                                  └──▶ neon face, waveform ring, piano roll
```

1. **Track.** MediaPipe returns 52 blendshape scores (such as `jawOpen` and `browInnerUp`), a 4×4 head transform and a dense face mesh for every camera frame, on the GPU where available.
2. **Calibrate.** Two seconds of your relaxed face give a per-feature median baseline; each feature's range then grows to your biggest movement, so everyone gets the full range. Head angles are measured from your neutral pose.
3. **Smooth.** A 1€ filter per feature removes jitter when you hold still without adding lag when you move fast.
4. **Map.** The patch bay turns features into controls through ranges and curves; winks and nods are detected as gestures.
5. **Quantize.** Head tilt picks one of the scale's notes through equal-width lanes with hysteresis, then blends between continuous glide and the exact note by the snap amount.
6. **Sound.** One always-running Web Audio voice: detuned oscillators, sub and breath, a soft-clip drive, a resonant low-pass, a three-formant talk box, vibrato, pan, tempo echo, a generated reverb and a compressor.

Full detail: [docs/FACE-TRACKING.md](docs/FACE-TRACKING.md) and [docs/SOUND.md](docs/SOUND.md).

## Engineering highlights

- **A pure core.** The `Instrument` (gestures → patch bay → quantizer), the calibration pipeline, the mapping layer and both simulated faces take plain numbers and return plain numbers. They are unit-tested in Node with no browser, camera or audio device.
- **The demo is a test.** The demo performer plays its song by _moving a face_, through the same pipeline as your camera. `tests/demo.test.ts` runs it through the real instrument at 60 fps and checks every note of the score lands on the right pitch with the mouth open, rests are silent, each nod produces exactly one drum hit, and the winks shift the octave up and back.
- **Axes you can trust.** Head-pose signs are derived from MediaPipe's documented coordinate frames and the roll sign is measured: `scripts/fake-camera.sh` turns a portrait into a rotating fake-camera clip, and a Playwright test checks the tilt reads the right way round. That test caught a reversed sign in the first draft.
- **Outlines that can't be wrong.** The face outlines are ordered loops through MediaPipe's mesh; a unit test checks every segment against the connection lists the library itself exports.
- **Privacy enforced, not promised.** Reading the tracking library's source turned up a usage-metrics logger. A Content-Security-Policy keeps every connection on the page's own origin, and the blocked request was confirmed in a real browser ([docs/PRIVACY.md](docs/PRIVACY.md)).
- **Self-hosted, lazy, offline-capable.** The model and WebAssembly runtime are served from the app's origin by a small Vite plugin, and the tracker's JavaScript is a separate chunk loaded only when the camera starts. First load is about 23 kB of gzipped JavaScript.
- **Musical details.** Scales in cents (true quarter tones for maqam Rast), vowel formants blended on a log-frequency scale, click-free parameter smoothing, a cached drive curve, a deterministic generated reverb.
- **Robust state.** Settings are validated field by field when loaded, so stale or hand-edited storage can't break start-up.

## Tech stack and why

| Choice                                                         | Why                                                                                                                                              |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **TypeScript (strict)**, no framework                          | The UI is small and mostly canvas; a framework would add weight without adding clarity. `noUncheckedIndexedAccess` is on.                        |
| **MediaPipe Face Landmarker**                                  | Blendshapes and a head transform out of the box, real time on phones, runs on-device in WebAssembly or WebGL.                                    |
| **Web Audio API**                                              | Native, low latency, with sample-accurate parameter automation, which is what makes face control sound smooth.                                   |
| **Canvas 2D**                                                  | Outlines, a waveform ring and a piano roll are a few hundred line segments; WebGL would be overkill. Glow is two cheap passes, not `shadowBlur`. |
| **Vite 8**                                                     | Fast dev server, code splitting for the lazy tracker chunk, and a tiny plugin to self-host the tracker files.                                    |
| **Vitest 5 + Playwright**                                      | Unit tests for the logic, browser tests with a fake camera for the glue.                                                                         |
| **ESLint (typescript-eslint strict, type-checked) + Prettier** | Consistent, reviewable code.                                                                                                                     |

## Project layout

```
src/
  app/        App (wiring), Instrument (pure core), capabilities, errors, settings, file names
  face/       types, MediaPipe wrapper, blendshapes, pose, calibration, 1€ filter, pipeline,
              gestures, outlines, camera source, demo performer + score, puppet
  mapping/    synth controls and units, patch-bay routes, presets
  music/      notes, scales, pitch quantizer
  synth/      Web Audio engine, vowel formants, reverb and drive DSP, recorder
  render/     face view, piano roll, fit and colour helpers
  ui/         side panel, toasts, DOM helpers
  stubs/      stand-ins used by the artifact preview build
tests/        Vitest unit tests (109)
e2e/          Playwright browser tests (7)
models/       face_landmarker.task (MediaPipe, Apache 2.0)
scripts/      fake-camera.sh: make a test clip from a portrait
docs/         architecture, face tracking, sound, privacy, screenshots
```

## Scripts

| Command                  | Does                                                                  |
| ------------------------ | --------------------------------------------------------------------- |
| `npm run dev`            | Dev server with hot reload                                            |
| `npm run build`          | Type-check and build the full app into `dist/`                        |
| `npm run build:artifact` | Build the camera-free preview into `dist-artifact/`                   |
| `npm run preview`        | Serve the production build                                            |
| `npm test`               | Unit tests                                                            |
| `npm run coverage`       | Unit tests with coverage thresholds                                   |
| `npm run test:e2e`       | Build, serve and run the Playwright browser tests                     |
| `npm run check`          | Everything CI runs before building: types, lint, formatting, coverage |
| `npm run format`         | Format with Prettier                                                  |

## Testing

- **109 unit tests** in `tests/` cover calibration, the 1€ filter, head pose, blendshape recipes, gestures, outlines (against MediaPipe's own topology), scales, the quantizer, routes, presets, vowels, DSP, the demo performer, the puppet, the instrument, settings, capability detection, error messages and file names. Coverage of the tested modules is about 99% of lines, enforced at 95% in CI.
- **7 Playwright tests** in `e2e/` run the production build in Chromium with a fake camera: the start screen, the demo playing a tune (checked through the audio analyser), the puppet following the pointer and winking, the camera starting the tracker with no request leaving the origin, a frame that forbids the camera, and patch-bay changes surviving a reload. The seventh runs only with `FACE_VIDEO` set, and checks with a real face that tilting changes the note the right way round:

```bash
scripts/fake-camera.sh my-selfie.jpg /tmp/face.y4m
FACE_VIDEO=/tmp/face.y4m npm run test:e2e
```

Set `CHROMIUM_PATH` to use an existing Chromium instead of Playwright's download. CI (`.github/workflows/ci.yml`) runs `npm run check`, both builds and the browser tests on every push and pull request.

## Browser support and graceful failure

Tested in Chromium (desktop and phone-sized). It targets current Chrome, Edge, Firefox and Safari, which all have the APIs it needs (`getUserMedia`, WebAssembly, Web Audio, Canvas 2D, MediaRecorder). Rather than failing after a click, the start screen explains up front when:

- the page isn't https or localhost (camera disabled, demo and puppet still work);
- the page is framed without camera permission;
- the browser has no camera API, no WebAssembly or no Web Audio.

If you refuse the camera, have none, or it's busy in another app, you get a plain message with the next step. If the tracker loses your face, notes fade out instead of sticking. Recording falls back to audio-only where the canvas can't be captured, and is disabled where MediaRecorder is missing.

## Accessibility

- All controls are real buttons, selects and inputs with labels; the panel uses proper tabs; the help is a native `<dialog>`.
- Every face control can also be played from the keyboard or with a single pointer in puppet mode, so the instrument doesn't require a camera or full facial movement.
- The patch bay lets you move any control to a movement that's comfortable for you.
- Status changes (loading, calibration, face lost, toasts) are announced through live regions.
- `prefers-reduced-motion` tones down the waveform ring and turns off the idle animation and transitions.

## Performance

- Tracking runs only on new camera frames (typically 30 per second) and the HUD shows the measured rate and whether the GPU or CPU delegate is active.
- Everything per-frame is allocation-light: meters update every third frame and only touch text when it changes; the drive curve is cached.
- The canvas is sized to the device pixel ratio (capped at 2).

## Privacy

Face tracking, sound and recording all happen in your browser. The camera image is never stored or sent, the tracker files come from the app's own origin, and a Content-Security-Policy blocks every off-origin connection, including MediaPipe's built-in usage metrics. See [docs/PRIVACY.md](docs/PRIVACY.md).

## Limitations and ideas

- **Not yet tried on real phones and webcams.** Tracking, calibration and the tilt direction were verified in headless Chromium with a fake camera built from a still photo, which can't open its mouth or turn its head, so mouth, brow and turn response with a live face, and real-device frame rates, still need hands-on testing. Safari and Firefox were not tested.
- One face, one voice. Polyphony (chords from the smile, say) and two-player duets are natural next steps.
- Ideas: MIDI output to drive other synths, a looper, per-user calibration profiles, and a "learn" button that wires a control to whichever feature you move next.

## Licence

MIT, see [LICENSE](LICENSE). Third-party components (MediaPipe runtime and model under Apache 2.0, Space Grotesk under the SIL OFL) are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
