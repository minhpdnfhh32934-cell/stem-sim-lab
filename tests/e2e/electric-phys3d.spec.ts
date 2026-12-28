declare const process: { env: Record<string, string | undefined> };
import { expect, test, type Page } from '@playwright/test';
import { openTopic } from './nav';

/**
 * Round 6b of #302: "Điện trường của điện tích điểm" in 3D. The scene opens in 2D (its canvas);
 * the switch under the HUD offers 3D, which draws the model's own field lines (turned about the
 * charges' line), the charges and E at M; the capacitor shows its uniform field. WebGL runs in
 * software (SwiftShader), never on the GPU.
 */
test.use({
  viewport: { width: 1366, height: 768 },
  launchOptions: {
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  },
});

interface Hook {
  frames(): number;
  state(): Record<string, unknown> | null;
}
const state = (page: Page) =>
  page.evaluate(() => {
    const h = (window as unknown as { __simlab3d?: Record<string, Hook | undefined> }).__simlab3d
      ?.electricField;
    return h ? { frames: h.frames(), state: h.state() } : null;
  });

// Every test starts at Medium quality: on a slow runner the start-up benchmark picks Low, which
// shows the 2D picture (only the first test set it before, so the others failed on CI, PR #312).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'stemsim.perf',
      JSON.stringify({ state: { preference: 'medium', benchmark: null }, version: 1 }),
    );
  });
});

test('Điện trường in 3D: field lines in space, E at M, the capacitor, back to 2D', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await openTopic(page, 'Vật lý', 'Điện trường của điện tích điểm');
  await expect(page.locator('.stage__hud-title')).toHaveText('Điện trường', {
    timeout: 20_000,
  });
  const sw = page.locator('.stage__view-switch');
  await expect(sw.getByRole('radio', { name: '2D' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.stage__canvas')).toBeVisible();
  await sw.getByRole('radio', { name: '3D' }).click();

  const view = page.locator('.bio3d[data-lesson="electricField"]');
  await expect(view.locator('canvas')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.stage__canvas')).toHaveCount(0);
  // The canvas tools (ruler, protractor…) do nothing in 3D: hidden there.
  await expect(page.locator('.stage__toolbar')).toHaveCount(0);
  await expect.poll(async () => (await state(page))?.frames ?? 0).toBeGreaterThan(0);
  const s = (await state(page))?.state as {
    lines: number;
    arrowheads: number;
    bare: number;
    charges: number;
  };
  // Two charges on one line: the plane's lines drawn three times (0°, 60°, 120°).
  expect(s.charges).toBe(2);
  expect(s.lines % 3).toBe(0);
  expect(s.lines).toBeGreaterThan(0);
  // An arrowhead on every line but the two that run towards the viewer.
  expect(s.bare).toBe(2);
  expect(s.arrowheads).toBe(s.lines - s.bare);
  await expect(view.locator('.chem-chip', { hasText: /^E\(M\) = .+ V\/m$/ })).toBeVisible();
  await expect(
    view.getByRole('img', { name: /Đường sức điện trong không gian; tại M: E = / }),
  ).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('field-3d.png') });

  // The capacitor: a uniform field between the plates, E = U/d.
  await page.getByRole('radio', { name: 'Tụ điện phẳng' }).click();
  await expect(view.locator('.chem-chip', { hasText: /^U = .+, d = .+, E = .+$/ })).toBeVisible();
  await expect
    .poll(async () => ((await state(page))?.state as { charges: number }).charges)
    .toBe(0);
  await page.screenshot({ path: testInfo.outputPath('plates-3d.png') });

  await view.getByRole('radio', { name: '2D' }).click();
  await expect(page.locator('.stage__canvas')).toBeVisible();
  await expect(page.locator('.stage__toolbar')).toBeVisible();
  await expect(view).toHaveCount(0);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

const potentialState = (page: Page) =>
  page.evaluate(() => {
    const h = (window as unknown as { __simlab3d?: Record<string, Hook | undefined> }).__simlab3d
      ?.electricPotential;
    return h ? (h.state() as { charge: number[]; planes: number } | null) : null;
  });

test('Điện thế in 3D: equipotential planes through M and N, the charge moved by the engine', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openTopic(page, 'Vật lý', 'Thế năng điện. Điện thế');
  await expect(page.locator('.stage__hud-title')).toHaveText('Thế năng điện. Điện thế', {
    timeout: 20_000,
  });
  await page.locator('.stage__view-switch').getByRole('radio', { name: '3D' }).click();
  const view = page.locator('.bio3d[data-lesson="electricPotential"]');
  await expect(view.locator('canvas')).toBeVisible({ timeout: 30_000 });
  // The example of p. 81: U = 36 V, M in the middle (18 V), N on the − plate (0 V).
  await expect(view.locator('.three-label', { hasText: 'VM = 18 V' })).toBeVisible();
  await expect.poll(async () => (await potentialState(page))?.planes).toBe(2);
  const before = (await potentialState(page))?.charge ?? [];
  expect(before[1]).toBeCloseTo(0.02, 12);
  // Run: the engine carries the charge from M down to N in 4 s; the 3D picture follows it.
  await page.getByRole('button', { name: 'Chạy (Space)' }).first().click();
  await expect
    .poll(async () => (await potentialState(page))?.charge[1] ?? 1, { timeout: 20_000 })
    .toBeLessThan(0.019);
  await page.screenshot({ path: testInfo.outputPath('potential-3d.png') });
  await expect
    .poll(async () => (await potentialState(page))?.charge[1] ?? 1, { timeout: 20_000 })
    .toBeCloseTo(0, 9);
  expect(errors).toEqual([]);
});

test('Cường độ dòng điện in 3D: ions, electrons drifting by the engine’s distance', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openTopic(page, 'Vật lý', 'Cường độ dòng điện');
  await expect(page.locator('.stage__hud-title')).toHaveText('Cường độ dòng điện', {
    timeout: 20_000,
  });
  await page.locator('.stage__view-switch').getByRole('radio', { name: '3D' }).click();
  const view = page.locator('.bio3d[data-lesson="electricCurrent"]');
  await expect(view.locator('canvas')).toBeVisible({ timeout: 30_000 });
  // The copper wire of p. 93: v = I/(nSe) = 0,1176 mm/s, shown to 3 digits as on the 2D canvas.
  await expect(view.locator('.chem-chip', { hasText: 'v = 0,118 mm/s' })).toBeVisible();
  const drift = () =>
    page.evaluate(() => {
      const h = (window as unknown as { __simlab3d?: Record<string, Hook | undefined> }).__simlab3d
        ?.electricCurrent;
      return (h?.state() as { s: number; electrons: number } | null) ?? null;
    });
  await expect.poll(async () => (await drift())?.electrons).toBe(60);
  await page.getByRole('button', { name: 'Chạy (Space)' }).first().click();
  await expect.poll(async () => (await drift())?.s ?? 0, { timeout: 20_000 }).toBeGreaterThan(0);
  await page.screenshot({ path: testInfo.outputPath('current-3d.png') });
  expect(errors).toEqual([]);
});

test('Tụ điện in 3D: the charge on each plate while the bank charges', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openTopic(page, 'Vật lý', 'Tụ điện');
  await expect(page.locator('.stage__hud-title')).toHaveText('Tụ điện', { timeout: 20_000 });
  await page.locator('.stage__view-switch').getByRole('radio', { name: '3D' }).click();
  const view = page.locator('.bio3d[data-lesson="capacitor"]');
  await expect(view.locator('canvas')).toBeVisible({ timeout: 30_000 });
  // 2, 3, 4 µF in series (p. 86): C = 12/13 µF; the same charge, so the same dots, on each.
  await expect(
    view.locator('.chem-chip', { hasText: 'Ghép nối tiếp, C = 0,9231 µF' }),
  ).toBeVisible();
  const dots = () =>
    page.evaluate(() => {
      const h = (window as unknown as { __simlab3d?: Record<string, Hook | undefined> }).__simlab3d
        ?.capacitor;
      return (h?.state() as { dots: number[] } | null)?.dots ?? null;
    });
  await expect.poll(dots).toEqual([0, 0, 0]);
  await page.getByRole('button', { name: 'Chạy (Space)' }).first().click();
  await expect.poll(dots, { timeout: 30_000 }).toEqual([36, 36, 36]);
  await page.screenshot({ path: testInfo.outputPath('capacitor-series-3d.png') });
  // In parallel: q = CU, so the dots go 2 : 3 : 4.
  await page.getByRole('radio', { name: 'Song song' }).click();
  await expect(view.locator('.chem-chip', { hasText: 'Ghép song song, C = 9 µF' })).toBeVisible();
  await page.getByRole('button', { name: 'Chạy (Space)' }).first().click();
  await expect.poll(dots, { timeout: 30_000 }).toEqual([18, 27, 36]);
  await page.screenshot({ path: testInfo.outputPath('capacitor-parallel-3d.png') });
  expect(errors).toEqual([]);
});
