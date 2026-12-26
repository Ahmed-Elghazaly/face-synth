# Privacy

## What stays on your device

Everything. The camera image goes from the `<video>` element straight into the face tracker running in your browser tab, on the GPU or in WebAssembly. Frames are never drawn anywhere except your screen, never stored, and never sent. The face model and the tracker runtime are served from the app's own origin, not from a CDN.

Recordings are made by your browser's MediaRecorder and saved as a download. Settings (preset, cables, tuning) are kept in your browser's `localStorage`.

## The one thing that tried to leave

While building Facetone, reading the bundled `@mediapipe/tasks-vision` package turned up two things:

1. Its `NOTICE` file says MediaPipe Tasks "send metrics about the performance and utilization of the APIs in your app to Google".
2. Its JavaScript contains a logger that, about once a minute, `POST`s usage records to `https://odml.pa.googleapis.com/v1/log` with an API key built into the WebAssembly. There is no option to turn it off.

The metrics are about API use, not camera images. But Facetone promises that nothing leaves the device, so `index.html` sets a Content-Security-Policy that only allows connections to the page's own origin:

```
connect-src 'self' data: blob:
```

The browser refuses the request. You can see it happen in the developer console after about a minute of camera use:

```
Connecting to 'https://odml.pa.googleapis.com/v1/log' violates the following Content Security Policy directive: "connect-src 'self' data: blob:". The action has been blocked.
```

That console line is expected and harmless: MediaPipe's logger notices the failure and stops trying. This was checked in headless Chromium by running the camera for 75 seconds and watching both the console and the network: the only off-origin attempt was this one, and it was blocked. The Playwright test "the camera starts the face tracker entirely from this origin" also asserts that no request leaves the origin during start-up.

The rest of the policy is just as strict: scripts only from the page's origin (plus `wasm-unsafe-eval`, which WebAssembly compilation needs), no plugins, no forms, no `<base>` changes.

## If you host it yourself

Keep the `<meta http-equiv="Content-Security-Policy">` in `index.html`, or send an equivalent header. If you add analytics of your own, you'll need to widen `connect-src`, and the promise on the start screen would no longer be true.
