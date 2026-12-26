# Contributing

1. `npm install`, then `npm run dev` and open the printed localhost address (the camera only works on localhost or https).
2. Keep logic in the pure modules (`src/face`, `src/music`, `src/mapping`, `src/app/Instrument.ts`) and cover it with a test in `tests/`. Browser glue (camera, Web Audio, canvas, DOM) stays thin.
3. Before pushing, run `npm run check` (types, lint, formatting, unit tests with coverage thresholds) and `npm run test:e2e` (builds and runs the browser tests).
4. New presets go in `src/mapping/patches.ts`; the tests check every preset is valid and playable.
5. Write in plain words, in code comments and in the UI. Explain why, not what.
