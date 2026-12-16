import { expect, test } from '@playwright/test';
import { openTopic } from './nav';

// Chromium's fake camera (a moving test pattern): the real MediaPipe worker loads and runs, it
// finds no hand, and the camera can be turned on and off like a learner would. MediaPipe hands
// each frame to WebGL in the worker: software WebGL (SwiftShader), never the GPU. The models come
// from `npm run fetch-models` (CI runs it before the E2E job).
test.use({
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  },
  permissions: ['camera'],
});

test('hand control turns the camera on and off and never calls MediaPipe home', async ({
  page,
}) => {
  const metrics: string[] = [];
  page.on('request', (r) => {
    if (/odml\.pa\.googleapis\.com/.test(r.url())) metrics.push(r.url());
  });
  // Belt and braces: even if one got out, it would not reach the network.
  await page.route(/odml\.pa\.googleapis\.com/, (route) => route.abort('blockedbyclient'));
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await openTopic(page, 'Vật lý', 'Con lắc đơn');
  await expect(page.locator('.stage__hud-title')).toHaveText('Con lắc đơn', { timeout: 20_000 });

  await page.getByRole('button', { name: 'Dùng tay (camera)' }).click();
  // The worker compiles MediaPipe's wasm and loads both models the first time.
  await expect(page.getByText('Camera đang bật')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Đưa một hoặc hai bàn tay vào khung hình.')).toBeVisible();
  // A live camera keeps sending frames: the frozen-picture check must not turn it off.
  await page.waitForTimeout(4000);
  await expect(page.getByText('Camera đang bật')).toBeVisible();

  const off = page.locator('.hand-panel').getByRole('button', { name: 'Tắt camera' });
  const box = await off.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
  await expect(page.locator('.hand-panel__preview')).toBeVisible();

  const scroll = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(scroll).toBeLessThanOrEqual(0);

  await off.click();
  await expect(page.locator('.hand-panel')).toHaveCount(0);
  // close() flushes MediaPipe's usage log: the worker's guard must refuse it.
  await page.waitForTimeout(1500);
  expect(metrics).toEqual([]);
  expect(errors).toEqual([]);
});

test('leaving the lesson turns the camera off', async ({ page }) => {
  await openTopic(page, 'Vật lý', 'Con lắc đơn');
  await page.getByRole('button', { name: 'Dùng tay (camera)' }).click();
  await expect(page.getByText('Camera đang bật')).toBeVisible({ timeout: 60_000 });
  await page
    .getByRole('complementary', { name: 'Thư viện chủ đề' })
    .getByRole('button', { name: 'Ném ngang', exact: true })
    .click();
  await expect(page.locator('.hand-panel')).toHaveCount(0);
});
