import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __CAMERA_INCLUDED__: 'true' },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Browser-only glue (camera, MediaPipe, Web Audio graph, canvas drawing,
      // DOM wiring) is exercised by the Playwright tests in e2e/; the logic
      // it calls is covered by unit tests.
      exclude: [
        'src/main.ts',
        'src/env.d.ts',
        'src/stubs/**',
        'src/app/App.ts',
        'src/app/downloads.ts',
        'src/face/CameraSource.ts',
        'src/face/MediaPipeTracker.ts',
        'src/synth/SynthEngine.ts',
        'src/synth/Recorder.ts',
        'src/render/FaceView.ts',
        'src/render/PitchRoll.ts',
        'src/ui/**',
      ],
      thresholds: { lines: 95, functions: 95, branches: 90, statements: 95 },
    },
  },
});
