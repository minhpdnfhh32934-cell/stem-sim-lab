import { expect, test } from '@playwright/test';

// The dev-only gesture recording page with Chromium's fake camera (a test pattern, no hand), so
// no header and no take is ever saved here; see hand-camera.spec.ts for the launch options.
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

test('the recording page asks for consent first and lets the camera go', async ({ page }) => {
  const metrics: string[] = [];
  const saves: string[] = [];
  page.on('request', (r) => {
    if (/odml\.pa\.googleapis\.com/.test(r.url())) metrics.push(r.url());
    if (r.url().includes('/__simlab/gestures')) saves.push(r.url());
  });
  await page.route(/odml\.pa\.googleapis\.com/, (route) => route.abort('blockedbyclient'));
  // Even if one were sent, it would not reach the folder of real recordings.
  await page.route('**/__simlab/gestures', (route) => route.abort('blockedbyclient'));
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/?dev=gestures');
  const start = page.getByRole('button', { name: 'Bắt đầu (bật camera)' });
  await expect(start).toBeVisible({ timeout: 20_000 });
  await expect(start).toBeDisabled();
  await page.getByLabel('Loại buổi').selectOption('pilot');
  await page.getByLabel('Mã người ghi').selectOption('P1');
  await page.getByLabel('Buổi ghi').selectOption('1');
  await page.getByLabel('Ánh sáng').selectOption('normal');
  await page.getByLabel('Tay thuận').selectOption('right');
  await expect(start).toBeDisabled();
  await page.getByRole('checkbox').check();
  await start.click();

  await expect(page.getByText('Camera đang bật')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Chưa thấy bàn tay')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tiếp', exact: true })).toBeDisabled();
  const off = page.getByRole('button', { name: 'Tắt camera' });
  expect((await off.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(40);
  // The off button stays in view on a short window (800 x 420 at 200 % zoom) with the largest text,
  // also at the end.
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--font-scale', '1.4');
  });
  await page.setViewportSize({ width: 400, height: 210 });
  await expect(off).toBeInViewport({ ratio: 1 });
  const scrolled = await page
    .getByTestId('simlab-gesture-recorder')
    .evaluate((el) => (el.scrollTo(0, el.scrollHeight), el.scrollTop));
  expect(scrolled).toBeGreaterThan(0);
  await expect(off).toBeInViewport({ ratio: 1 });
  const scroll = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(scroll).toBeLessThanOrEqual(0);

  await off.click();
  await expect(page.getByText('Camera đang bật')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Bật camera' })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(metrics).toEqual([]);
  expect(saves).toEqual([]);
  expect(errors).toEqual([]);
});

test('the app opens as usual without the parameter', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('simlab-gesture-recorder')).toHaveCount(0);
  await expect(page.getByText('Virtual Lab').first()).toBeVisible({ timeout: 20_000 });
});
