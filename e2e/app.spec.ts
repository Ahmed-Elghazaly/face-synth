import { expect, test, type Page } from '@playwright/test';

interface Snapshot {
  mode: string;
  source: string | null;
  present: boolean;
  note: string;
  volume: number;
  octave: number;
  patch: string;
  delegate: string | null;
  calibrating: boolean;
  features: Record<string, number>;
  outputRms: number;
}

const snapshot = (page: Page) =>
  page.evaluate(() => (window as unknown as { __facetone: { snapshot(): Snapshot } }).__facetone.snapshot());

/** Fail the test on any uncaught error or console error. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    // MediaPipe logs its own start-up INFO lines through console.error.
    if (m.type() === 'error' && !m.text().startsWith('INFO:')) errors.push(m.text());
  });
  return errors;
}

test('the start screen offers camera, demo and puppet', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Play music with your face' })).toBeVisible();
  for (const name of [/Use my camera/, /Watch the demo/, /Play with mouse or keys/]) {
    await expect(page.getByRole('button', { name })).toBeEnabled();
  }
  await expect(page.getByRole('button', { name: /Talk box/ })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('the demo performer plays a tune through the synth', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Watch the demo/ }).click();
  await expect(page.locator('#caption')).toContainText('Tilt your head');
  const notes = new Set<string>();
  let loudest = 0;
  for (let i = 0; i < 24; i++) {
    await page.waitForTimeout(250);
    const s = await snapshot(page);
    if (s.volume > 0.2) notes.add(s.note);
    loudest = Math.max(loudest, s.outputRms);
  }
  expect(notes.size).toBeGreaterThanOrEqual(4);
  expect(loudest).toBeGreaterThan(0.02);
  expect(errors).toEqual([]);
});

test('the puppet sings while pressed and follows the pointer', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Play with mouse or keys/ }).click();
  const box = (await page.locator('#face-canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2);
  await page.mouse.down();
  await expect.poll(async () => (await snapshot(page)).volume).toBeGreaterThan(0.5);
  const high = await snapshot(page);
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.2, { steps: 4 });
  await expect.poll(async () => (await snapshot(page)).features.headTilt).toBeLessThan(-0.5);
  expect((await snapshot(page)).note).not.toBe(high.note);
  await page.mouse.up();
  await expect.poll(async () => (await snapshot(page)).volume).toBeLessThan(0.01);
  // Wink right with P: up an octave.
  await page.keyboard.press('p');
  await expect.poll(async () => (await snapshot(page)).octave).toBe(1);
});

test('the camera starts the face tracker entirely from this origin', async ({ page }) => {
  const errors = watchErrors(page);
  const offOrigin: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname) && !['data:', 'blob:'].includes(url.protocol)) {
      offOrigin.push(r.url());
    }
  });
  await page.goto('/');
  await page.getByRole('button', { name: /Use my camera/ }).click();
  await expect.poll(async () => (await snapshot(page)).mode, { timeout: 60_000 }).toBe('playing');
  const s = await snapshot(page);
  expect(['GPU', 'CPU']).toContain(s.delegate);
  await expect(page.locator('#perf')).toContainText('fps');
  if (!process.env.FACE_VIDEO) {
    // Chromium's fake camera shows a test pattern, not a face.
    await expect(page.locator('#status')).toContainText('Looking for your face');
  }
  expect(offOrigin).toEqual([]);
  expect(errors).toEqual([]);
});

test('a page that forbids the camera explains itself and still offers the demo', async ({ page }) => {
  await page.goto('/');
  await page.setContent(
    `<iframe src="http://localhost:4173/" allow="camera 'none'" width="1000" height="700"></iframe>`,
  );
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('button', { name: /Use my camera/ })).toBeDisabled();
  await expect(frame.locator('#camera-note')).toContainText("doesn't allow camera access");
  await expect(frame.getByRole('button', { name: /Watch the demo/ })).toBeEnabled();
});

test('patch-bay changes survive a reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Patch bay' }).click();
  await page.locator('#route-pitch').selectOption('headTurn');
  await page.getByRole('button', { name: /Acid squelch/ }).click();
  await page.getByRole('button', { name: /Talk box/ }).click();
  // Changing preset resets the cables to the preset's own.
  await expect(page.locator('#route-pitch')).toHaveValue('headTilt');
  await page.locator('#route-space').selectOption('cheekPuff');
  await page.reload();
  await page.getByRole('tab', { name: 'Patch bay' }).click();
  await expect(page.locator('#route-space')).toHaveValue('cheekPuff');
});

test('with a real face on the fake camera, tilting the head changes the note', async ({ page }) => {
  test.skip(!process.env.FACE_VIDEO, 'Set FACE_VIDEO to a clip made with scripts/fake-camera.sh');
  await page.goto('/');
  await page.getByRole('button', { name: /Use my camera/ }).click();
  await expect.poll(async () => (await snapshot(page)).present, { timeout: 60_000 }).toBe(true);
  // The clip: upright (calibration), then rotated clockwise in the image (a
  // tilt toward the subject's left shoulder), then counter-clockwise.
  await expect.poll(async () => (await snapshot(page)).features.headTilt, { timeout: 20_000 }).toBeLessThan(-0.3);
  await expect.poll(async () => (await snapshot(page)).features.headTilt, { timeout: 20_000 }).toBeGreaterThan(0.3);
});
