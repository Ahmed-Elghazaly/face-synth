import { defineConfig } from '@playwright/test';

/**
 * Browser tests against the production build.
 *
 * `npm run test:e2e` builds the app, serves it with `vite preview` and drives
 * it in Chromium with a fake camera and fake permission prompts. Set
 * CHROMIUM_PATH to use an already-installed Chromium instead of Playwright's
 * own download. Set FACE_VIDEO to a .y4m clip (see scripts/fake-camera.sh) to
 * also run the real-face axis check.
 */
const executablePath = process.env.CHROMIUM_PATH;
const faceVideo = process.env.FACE_VIDEO;

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1280, height: 800 },
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      args: [
        '--no-sandbox',
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--autoplay-policy=no-user-gesture-required',
        ...(faceVideo ? [`--use-file-for-fake-video-capture=${faceVideo}`] : []),
      ],
    },
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
