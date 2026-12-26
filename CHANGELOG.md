# Changelog

## 1.0.0 (2026-12-20)

First release.

- Face tracking in the browser with MediaPipe Face Landmarker, served from the app's own origin.
- Per-person calibration (median of a two-second neutral face, adaptive ranges) and 1€ smoothing.
- Winks change octave, nods play drums.
- Monophonic Web Audio synth with drive, resonant filter, a three-formant talk box, vibrato, echo and reverb.
- Five presets: Talk box, Theremin, Acid squelch, Maqam Hijaz and Choir; nine scales including quarter-tone maqam Rast.
- Patch bay to rewire any face feature to any control; settings persist.
- Pitch quantizer with equal-width lanes, hysteresis and adjustable snapping.
- Demo performer and pointer/keyboard puppet for playing without a camera.
- Video recording of a performance with MediaRecorder.
- Content-Security-Policy that keeps every request on the app's own origin.
- 109 unit tests, 7 Playwright browser tests, GitHub Actions CI and a GitHub Pages deploy.
