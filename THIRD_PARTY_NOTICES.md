# Third-party notices

Facetone's own code is MIT-licensed (see [LICENSE](LICENSE)). It ships with, or builds in, the following work by others.

## MediaPipe Tasks Vision (`@mediapipe/tasks-vision` 1.5.0)

- **What:** the JavaScript API and WebAssembly runtime for MediaPipe's Face Landmarker, which tracks the face.
- **Licence:** Apache License 2.0. Copyright Google LLC.
- **Where:** installed from npm; `vite.config.ts` copies `vision_wasm_internal.js` and `vision_wasm_internal.wasm` from `node_modules` into the build at `mediapipe/`. The runtime bundles further open-source components (TensorFlow Lite, XNNPACK, Abseil, OpenCV and others) whose notices are in `node_modules/@mediapipe/tasks-vision/NOTICE`.
- **Note:** the package's NOTICE says it sends usage metrics to Google. Facetone's Content-Security-Policy blocks that request; see [docs/PRIVACY.md](docs/PRIVACY.md).

## MediaPipe Face Landmarker model (`models/face_landmarker.task`)

- **What:** the face detection, 478-point mesh and 52-blendshape model, float16, version 1.
- **Source:** `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task`
- **SHA-256:** `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`
- **Licence:** Apache License 2.0, as stated on MediaPipe's Face Landmarker model card. Copyright Google LLC.
- **Why it's committed:** so the app builds and runs offline, and CI never depends on a download.

## Space Grotesk (`@fontsource-variable/space-grotesk` 5.3.1)

- **What:** the interface typeface.
- **Licence:** SIL Open Font License 1.1. Copyright the Space Grotesk Project Authors (Florian Karsten).
- **Where:** bundled into the full build by Vite. The artifact preview build uses the system font instead.

## Facts and published data

- **Vowel formants** in `src/synth/vowels.ts` are averaged, rounded values after Peterson & Barney (1952) and the formant tables in the Csound manual. Measurements, not copied text.
- **The 1€ filter** in `src/face/oneEuro.ts` is an original implementation of the algorithm published by Casiez, Roussel and Vogel (CHI 2012).
- **Face mesh landmark indices** in `src/face/contours.ts` refer to MediaPipe's canonical face topology (Apache 2.0); the unit tests check them against the connection lists the library exports.

## Development tools

Vite, TypeScript, Vitest, Playwright, ESLint, typescript-eslint, Prettier and their dependencies are used to build and test the project and are not shipped. Their licences are in their packages under `node_modules`.
