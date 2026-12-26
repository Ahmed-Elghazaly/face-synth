import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const require = createRequire(import.meta.url);
const root = dirname(fileURLToPath(import.meta.url));

/**
 * The face tracker's runtime files, served from our own origin instead of
 * Google's CDN, so the app works offline, inside sandboxes that block outside
 * requests, and under a strict `connect-src 'self'` Content-Security-Policy.
 * The WebAssembly files are read straight from node_modules, so they always
 * match the installed JavaScript API version.
 */
function selfHostedTracker(): Plugin {
  // The package's exports map hides package.json, so resolve its entry point instead.
  const wasmDir = join(dirname(require.resolve('@mediapipe/tasks-vision')), 'wasm');
  const files: Record<string, string> = {
    'mediapipe/vision_wasm_internal.js': join(wasmDir, 'vision_wasm_internal.js'),
    'mediapipe/vision_wasm_internal.wasm': join(wasmDir, 'vision_wasm_internal.wasm'),
    'models/face_landmarker.task': join(root, 'models', 'face_landmarker.task'),
  };
  const types: Record<string, string> = {
    js: 'text/javascript',
    wasm: 'application/wasm',
    task: 'application/octet-stream',
  };
  return {
    name: 'self-hosted-tracker',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0] ?? '';
        const name = Object.keys(files).find((file) => path.endsWith(`/${file}`));
        if (!name) return next();
        res.setHeader('Content-Type', types[name.split('.').pop() ?? ''] ?? 'application/octet-stream');
        res.end(readFileSync(files[name]!));
      });
    },
    generateBundle() {
      for (const [fileName, source] of Object.entries(files)) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(source) });
      }
    },
  };
}

/** The preview runs inside a host frame with its own policy; ours would block the host's scripts. */
function dropOwnCsp(): Plugin {
  return {
    name: 'drop-own-csp',
    transformIndexHtml: (html) =>
      html.replace(
        /\s*<!--\s*Nothing this page loads[\s\S]*?-->\s*<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/,
        '',
      ),
  };
}

/**
 * `npm run build` makes the full app in dist/.
 *
 * `npm run build:artifact` makes a small preview in dist-artifact/ for hosting
 * inside a sandboxed frame (such as a Claude artifact), which can't use the
 * camera anyway: relative paths, readable unminified code, and no binary
 * files at all. The face tracker and the font are swapped for stubs, so the
 * preview offers the demo and puppet modes only. The page's own CSP is dropped,
 * because the host frame applies its own (which also blocks outside requests).
 */
export default defineConfig(({ mode }) => {
  const preview = mode === 'artifact';
  return {
    base: preview ? './' : '/',
    plugins: preview ? [dropOwnCsp()] : [selfHostedTracker()],
    resolve: preview
      ? {
          alias: {
            '@mediapipe/tasks-vision': join(root, 'src/stubs/no-mediapipe.ts'),
            '@fontsource-variable/space-grotesk': join(root, 'src/stubs/no-font.css'),
          },
        }
      : {},
    define: { __CAMERA_INCLUDED__: JSON.stringify(!preview) },
    build: {
      target: 'es2022',
      sourcemap: !preview,
      minify: !preview,
      outDir: preview ? 'dist-artifact' : 'dist',
      // The MediaPipe JS API is ~170 kB; it is loaded lazily, only when the camera starts.
      chunkSizeWarningLimit: 700,
    },
  };
});
