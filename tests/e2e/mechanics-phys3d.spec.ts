declare const process: { env: Record<string, string | undefined> };
import { expect, test, type Page } from '@playwright/test';
import { BASKET_NET_END } from '../../src/physics/projectile/basketDragEngine';
import {
  BASKET_COURT,
  BASKET_RING_SCORING_MARGIN,
  BASKET_SHOT_DISTANCE,
} from '../../src/physics/projectile/variants';
import { openTopic } from './nav';

/**
 * Round 6g of #302: the throw lessons in 3D. The ball is where the engine puts it; it lands at
 * the range of the closed form. WebGL runs in software (SwiftShader).
 */
test.use({
  viewport: { width: 1366, height: 768 },
  launchOptions: {
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  },
});

// Every test starts at Medium quality (on a slow runner the start-up benchmark picks Low: 2D).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'stemsim.perf',
      JSON.stringify({ state: { preference: 'medium', benchmark: null }, version: 1 }),
    );
  });
});

interface ThrowState {
  x: number;
  y: number;
  landed: boolean;
  path: number;
}
const throwState = (page: Page, lesson: string) =>
  page.evaluate((l) => {
    const h = (
      window as unknown as {
        __simlab3d?: Record<string, { state(): ThrowState | null } | undefined>;
      }
    ).__simlab3d?.[l];
    return h?.state() ?? null;
  }, lesson);

/**
 * Opens a throw lesson in 3D, runs it to the landing and checks that the numbers the app
 * computed (`values`: H, L) are on screen, never hidden by the ground's metre marks.
 */
async function throwIn3d(
  page: Page,
  topic: string,
  lesson: string,
  range: number,
  values: readonly RegExp[],
) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openTopic(page, 'Vật lý', topic);
  // The HUD shows the scene's title, which may say more ("Rơi tự do và ném thẳng đứng").
  await expect(page.locator('.stage__hud-title')).toHaveText(new RegExp(`^${topic}`), {
    timeout: 20_000,
  });
  await page.locator('.stage__view-switch').getByRole('radio', { name: '3D' }).click();
  const view = page.locator(`.bio3d[data-lesson="${lesson}"]`);
  await expect(view.locator('canvas')).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await throwState(page, lesson))?.path).toBe(21);
  await page.getByRole('button', { name: /^Chạy/ }).first().click();
  await expect
    .poll(async () => (await throwState(page, lesson))?.landed, { timeout: 30_000 })
    .toBe(true);
  const s = await throwState(page, lesson);
  // The engine lands the ball exactly at y = 0, at the closed form's range (g = 9,8 m/s²).
  expect(s?.y).toBeCloseTo(0, 6);
  expect(s?.x ?? NaN).toBeCloseTo(range, 2);
  // Every computed label is visible and its actual text box stays inside the view.
  for (const text of values) {
    const label = view.locator('.bio3d__labels > div', { hasText: text });
    await expect(label).toBeVisible();
    const [viewBox, labelBox] = await Promise.all([view.boundingBox(), label.boundingBox()]);
    if (!viewBox || !labelBox) throw new Error(`No bounding box for ${text}`);
    expect(labelBox.x).toBeGreaterThanOrEqual(viewBox.x - 1);
    expect(labelBox.y).toBeGreaterThanOrEqual(viewBox.y - 1);
    expect(labelBox.x + labelBox.width).toBeLessThanOrEqual(viewBox.x + viewBox.width + 1);
    expect(labelBox.y + labelBox.height).toBeLessThanOrEqual(viewBox.y + viewBox.height + 1);
  }
  return { view, errors };
}

test('Ném xiên in 3D: the ball lands at L = v₀²/g', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const { view, errors } = await throwIn3d(page, 'Ném xiên', 'obliqueProjectile', 225 / 9.8, [
    /^H = /,
    /^L = /,
  ]);
  await expect(view.getByText('vị trí tính trước bằng công thức', { exact: false })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('oblique-3d.png') });
  await view.getByRole('radio', { name: '2D' }).click();
  await expect(page.locator('.stage__view-switch')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Ném ngang in 3D: from h₀ = 45 m the ball lands at v₀·√(2h₀/g)', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const { view, errors } = await throwIn3d(
    page,
    'Ném ngang',
    'horizontalProjectile',
    10 * Math.sqrt((2 * 45) / 9.8),
    [/^L = /],
  );
  // The given height is in the Inspector; over the view only when presenting (#454).
  await expect(view.locator('.chem-chip', { hasText: /h₀ = 45 m/ })).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath('horizontal-3d.png') });
  expect(errors).toEqual([]);
});

test('the drone and table-edge simulations open from the Ném ngang row in 3D', async ({
  page,
}, testInfo) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const missing: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (response) => {
    if (response.url().includes('/places/') && !response.ok()) missing.push(response.url());
  });
  // The drone's starting values (droneDrop defaults); the test runner cannot import the scene
  // module (its JSON imports need the bundler).
  const droneDefaults = { v0: 6, h0: 15 };
  const droneRange = droneDefaults.v0 * Math.sqrt((2 * droneDefaults.h0) / 9.8);
  await openTopic(page, 'Vật lý', 'Ném ngang');
  const row = page.getByRole('tablist', { name: 'Các mô phỏng của bài' });
  for (const [name, lesson, range] of [
    ['Drone thả hàng', 'droneDrop', droneRange],
    ['Bi lăn khỏi mép bàn', 'tableEdge', 2 * Math.sqrt((2 * 0.8) / 9.8)],
  ] as const) {
    await row.getByRole('tab', { name, exact: true }).click();
    await expect(page.locator('.stage__hud-title')).toHaveText(name, { timeout: 20_000 });
    await page.locator('.stage__view-switch').getByRole('radio', { name: '3D' }).click();
    const view = page.locator(`.bio3d.phys3d--place[data-lesson="${lesson}"]`);
    await expect(view.locator('canvas')).toBeVisible({ timeout: 60_000 });
    if (lesson === 'droneDrop') {
      await expect(view.locator('.chem-chip').first()).toContainText(
        new RegExp(`v₀ = ${droneDefaults.v0} m/s`),
      );
      await expect(view.locator('.chem-chip').first()).toContainText(
        new RegExp(`h₀ = ${droneDefaults.h0} m`),
      );
    }
    await page.getByRole('button', { name: /^Chạy/ }).first().click();
    await expect
      .poll(async () => (await throwState(page, lesson))?.landed, { timeout: 60_000 })
      .toBe(true);
    const state = await throwState(page, lesson);
    expect(state?.x ?? NaN).toBeCloseTo(range, 2);
    expect(state?.y ?? NaN).toBeCloseTo(0, 6);
    await page.screenshot({ path: testInfo.outputPath(`${lesson}-row-3d.png`) });
  }
  expect(missing).toEqual([]);
  expect(errors).toEqual([]);
});

test('shot put in the oblique-throw lesson uses its default release and lands at the ideal range', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  // Keep these explicit: the E2E test must not import the bundled scene module.
  const release = { v0: 12, angleDegrees: 40, h0: 2 };
  const g = 9.8;
  const angle = (release.angleDegrees * Math.PI) / 180;
  const vy = release.v0 * Math.sin(angle);
  const expectedRange =
    release.v0 * Math.cos(angle) * ((vy + Math.sqrt(vy ** 2 + 2 * g * release.h0)) / g);

  await openTopic(page, 'Vật lý', 'Ném xiên');
  const row = page.getByRole('tablist', { name: 'Các mô phỏng của bài' });
  await row.getByRole('tab', { name: 'Ném tạ' }).click();
  await expect(page.locator('.stage__hud-title')).toHaveText('Ném tạ', { timeout: 20_000 });
  await page.locator('.stage__view-switch').getByRole('radio', { name: '3D' }).click();
  const view = page.locator('.bio3d.phys3d--place[data-lesson="shotPut"]');
  await expect(view.locator('canvas')).toBeVisible({ timeout: 60_000 });
  const header = view.locator('.chem-chip').first();
  await expect(header).toContainText(/v₀ = 12 m\/s/);
  await expect(header).toContainText(/α = 40°/);
  await expect(header).toContainText(/h₀ = 2 m/);
  await expect.poll(async () => (await throwState(page, 'shotPut'))?.path).toBe(21);
  await page.getByRole('button', { name: /^Chạy/ }).first().click();
  await expect
    .poll(async () => (await throwState(page, 'shotPut'))?.landed, { timeout: 60_000 })
    .toBe(true);
  const state = await throwState(page, 'shotPut');
  expect(state?.x ?? NaN).toBeCloseTo(expectedRange, 2);
  expect(state?.y ?? NaN).toBeCloseTo(0, 6);
  await page.screenshot({ path: testInfo.outputPath('shotPut-row-3d.png') });
  expect(errors).toEqual([]);
});

test('both basketball shots open on the court in the oblique-throw row with computed defaults', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  // Both open at 7.2 m/s: it scores without air, and falls short with it.
  const targets = [
    ['Ném bóng rổ', 'basketShot', '7,2'],
    ['Ném bóng rổ có sức cản', 'basketShotDrag', '7,2'],
  ] as const;
  await openTopic(page, 'Vật lý', 'Ném xiên');
  const row = page.getByRole('tablist', { name: 'Các mô phỏng của bài' });
  for (const [name, lesson, speed] of targets) {
    await row.getByRole('tab', { name, exact: true }).click();
    await expect(page.locator('.stage__hud-title')).toHaveText(name, { timeout: 20_000 });
    await page.locator('.stage__view-switch').getByRole('radio', { name: '3D' }).click();
    const view = page.locator(`.bio3d.phys3d--place[data-lesson="${lesson}"]`);
    await expect(view.locator('canvas')).toBeVisible({ timeout: 60_000 });
    const header = view.locator('.chem-chip').first();
    await expect(header).toContainText(new RegExp(`v₀ = ${speed} m/s`));
    await expect(header).toContainText(/α = 52°/);
    await expect(header).toContainText(/h₀ = 2,1 m/);
    // One line, the whole caption on a click.
    const caption = view.locator('.bio3d__caption');
    const shown = caption.locator('.bio3d__caption-text');
    await expect(shown).toHaveText('Hình minh họa · Nền: ảnh chụp thật');
    await caption.getByRole('button').click();
    await expect(shown).toContainText('không phải vạch kẻ sân bóng rổ');
    await caption.getByRole('button').click();
    await page.getByRole('button', { name: /^Chạy/ }).first().click();
    await expect
      .poll(async () => (await throwState(page, lesson))?.landed, { timeout: 60_000 })
      .toBe(true);
    // The run ends where the ball meets the basket: under the net for the shot that scores, at
    // the front of the net, short of the ring's middle, for the one the air slows down.
    const state = await throwState(page, lesson);
    const short = BASKET_SHOT_DISTANCE - (state?.x ?? NaN);
    if (lesson === 'basketShot') {
      expect(state?.y ?? NaN).toBeCloseTo(BASKET_NET_END, 6);
      expect(Math.abs(short)).toBeLessThan(BASKET_COURT.ringInnerDiameter / 2);
    } else {
      expect(state?.y ?? NaN).toBeLessThan(BASKET_COURT.ringHeight);
      expect(short).toBeGreaterThan(BASKET_RING_SCORING_MARGIN);
    }
    if (lesson === 'basketShotDrag') await expect(caption).toContainText('không cản');
    await page.screenshot({ path: testInfo.outputPath(`${lesson}-court-3d.png`) });
  }
  expect(errors).toEqual([]);
});

test('Rơi tự do in 3D: dropped from h₀ = 45 m it lands right below, with no range', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const { view, errors } = await throwIn3d(page, 'Rơi tự do', 'freeFall', 0, []);
  await expect(view.locator('.bio3d__labels > div', { hasText: /^L = / })).toHaveCount(0);
  await expect(view.locator('.chem-chip', { hasText: /h₀ = 45 m/ })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('the other simulations of Rơi tự do in 3D, each in its real place (#454)', async ({
  page,
}, testInfo) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const missing: string[] = [];
  page.on('response', (r) => {
    if (r.url().includes('/places/') && !r.ok()) missing.push(r.url());
  });
  await openTopic(page, 'Vật lý', 'Rơi tự do');
  const row = page.getByRole('tablist', { name: 'Các mô phỏng của bài' });
  const state = (lesson: string) =>
    page.evaluate((l) => {
      const all = (
        window as unknown as {
          __simlab3d?: Record<string, { state(): Record<string, unknown> | null } | undefined>;
        }
      ).__simlab3d;
      return all?.[l]?.state() ?? null;
    }, lesson);
  // What each one shows at its end: the timer's reading √(2·0,8/9,8), both spheres on the ground,
  // the ruler caught after 20 cm.
  for (const [name, lesson, end] of [
    ['Đo g bằng cổng quang', 'gravityTiming', { reading: '0,404 s' }],
    ['Không khí và chân không', 'fluidFall', { y: 0 }],
    ['Thước rơi', 'reactionRuler', { fallen: 0.2, caught: true }],
  ] as const) {
    await row.getByRole('tab', { name, exact: true }).click();
    await expect(page.locator('.stage__view-switch')).toBeVisible({ timeout: 20_000 });
    await page.locator('.stage__view-switch').getByRole('radio', { name: '3D' }).click();
    const view = page.locator(`.bio3d.phys3d--place[data-lesson="${lesson}"]`);
    await expect(view.locator('canvas')).toBeVisible({ timeout: 60_000 });
    await page.getByRole('button', { name: /^Chạy/ }).first().click();
    await expect.poll(() => state(lesson), { timeout: 60_000 }).toMatchObject(end);
    await page.screenshot({ path: testInfo.outputPath(`${lesson}-3d.png`) });
  }
  expect(missing).toEqual([]);
  expect(errors).toEqual([]);
});

test('Chuyển động tròn đều in 3D: the body stays on the circle, v ⊥ r, a towards the centre', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openTopic(page, 'Vật lý', 'Chuyển động tròn đều');
  await page.locator('.stage__view-switch').getByRole('radio', { name: '3D' }).click();
  const view = page.locator('.bio3d[data-lesson="uniformCircularMotion"]');
  await expect(view.locator('canvas')).toBeVisible({ timeout: 30_000 });
  const read = () =>
    page.evaluate(() => {
      const h = (
        window as unknown as {
          __simlab3d?: Record<
            string,
            { state(): { at: number[]; v: number[]; a: number[] } | null } | undefined
          >;
        }
      ).__simlab3d?.uniformCircularMotion;
      return h?.state() ?? null;
    });
  await page.getByRole('button', { name: /^Chạy/ }).first().click();
  await page.waitForTimeout(1500);
  const s = await read();
  const [x = 0, , z = 0] = s?.at ?? [];
  const [vx = 0, , vz = 0] = s?.v ?? [];
  const [ax = 0, , az = 0] = s?.a ?? [];
  // r = 1 m by default: the body is on the circle, v is tangent, a points to the centre (the
  // engine's state reaches the page in single precision: 5 digits).
  expect(Math.hypot(x, z)).toBeCloseTo(1, 5);
  expect(vx * x + vz * z).toBeCloseTo(0, 5);
  expect((ax * x + az * z) / (Math.hypot(ax, az) * Math.hypot(x, z))).toBeCloseTo(-1, 5);
  await page.screenshot({ path: testInfo.outputPath('circular-3d.png') });
  expect(errors).toEqual([]);
});

test('Định luật II Kepler in 3D: the orbit, equal slices, the swept one follows the planet', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openTopic(page, 'Vật lý', 'Định luật II Kepler');
  await page.locator('.stage__view-switch').getByRole('radio', { name: '3D' }).click();
  const view = page.locator('.bio3d[data-lesson="keplerOrbit"]');
  await expect(view.locator('canvas')).toBeVisible({ timeout: 30_000 });
  const slice = () =>
    page.evaluate(() => {
      const h = (
        window as unknown as {
          __simlab3d?: Record<string, { state(): { slice: number } | null } | undefined>;
        }
      ).__simlab3d?.keplerOrbit;
      return h?.state()?.slice ?? -1;
    });
  expect(await slice()).toBe(0);
  await page.getByRole('button', { name: /^Chạy/ }).first().click();
  // T = 12 s, N = 6 by default: a new slice every 2 s.
  await expect.poll(slice, { timeout: 20_000 }).toBeGreaterThan(0);
  await expect(view.getByText('Mặt Trời', { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('kepler-3d.png') });
  expect(errors).toEqual([]);
});

test('Con lắc đơn in 3D: the bob swings on its string, ℓ from the pivot, within ±α₀', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openTopic(page, 'Vật lý', 'Con lắc đơn');
  await page.locator('.stage__view-switch').getByRole('radio', { name: '3D' }).click();
  const view = page.locator('.bio3d[data-lesson="simplePendulum"]');
  await expect(view.locator('canvas')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /^Chạy/ }).first().click();
  await page.waitForTimeout(1200);
  const s = await page.evaluate(() => {
    const h = (
      window as unknown as {
        __simlab3d?: Record<string, { state(): { th: number; bob: number[] } | null } | undefined>;
      }
    ).__simlab3d?.simplePendulum;
    return h?.state() ?? null;
  });
  // ℓ = 1 m and α₀ = 60° by default.
  expect(Math.hypot(...(s?.bob ?? []))).toBeCloseTo(1, 5);
  expect(Math.abs(s?.th ?? 9)).toBeLessThanOrEqual(Math.PI / 3 + 1e-5);
  await page.screenshot({ path: testInfo.outputPath('pendulum-3d.png') });
  expect(errors).toEqual([]);
});

test('Con lắc lò xo in 3D: the block oscillates within ±A, horizontal then vertical', async ({
  page,
}, testInfo) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openTopic(page, 'Vật lý', 'Con lắc lò xo');
  await page.locator('.stage__view-switch').getByRole('radio', { name: '3D' }).click();
  const view = page.locator('.bio3d[data-lesson="springPendulum"]');
  await expect(view.locator('canvas')).toBeVisible({ timeout: 30_000 });
  const read = () =>
    page.evaluate(() => {
      const h = (
        window as unknown as {
          __simlab3d?: Record<
            string,
            { state(): { x: number; block: number[] } | null } | undefined
          >;
        }
      ).__simlab3d?.springPendulum;
      return h?.state() ?? null;
    });
  await page.getByRole('button', { name: /^Chạy/ }).first().click();
  await page.waitForTimeout(800);
  // x₀ = 5 cm, v₀ = 0, no damping: the block stays within ±5 cm, on the ground line.
  const h = await read();
  expect(Math.abs(h?.x ?? 9)).toBeLessThanOrEqual(0.05 + 1e-6);
  expect(h?.block[0]).toBeCloseTo(h?.x ?? NaN, 6);
  await page.screenshot({ path: testInfo.outputPath('spring-h-3d.png') });
  await page.getByRole('radio', { name: 'Thẳng đứng' }).click();
  await expect(view.getByText('VTCB', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: /^Chạy/ }).first().click();
  await page.waitForTimeout(800);
  const v = await read();
  expect(v?.block[0]).toBe(0);
  expect(v?.block[1]).toBeCloseTo(v?.x ?? NaN, 6);
  await page.screenshot({ path: testInfo.outputPath('spring-v-3d.png') });
  expect(errors).toEqual([]);
});

test('the Newton simulations open from their rows in 3D and run to the end (#454)', async ({
  page,
}, testInfo) => {
  test.setTimeout(360_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const state = (lesson: string) =>
    page.evaluate((l) => {
      const all = (
        window as unknown as {
          __simlab3d?: Record<string, { state(): Record<string, number> | null } | undefined>;
        }
      ).__simlab3d;
      return all?.[l]?.state() ?? null;
    }, lesson);
  for (const [topic, name, lesson] of [
    ['Các định luật Newton', 'Xe đẩy sau khi buông tay', 'coastingCart'],
    ['Các định luật Newton', 'Tời kéo xe chở hàng', 'cargoTow'],
    ['Các định luật Newton', 'Thùng hàng trên xe ben', 'dumpBed'],
    ['Các định luật Newton', 'Đẩy túi đậu vào vạch', 'bagSlide'],
    ['Định luật III Newton', 'Bệ phóng xe đồ chơi', 'springLauncher'],
  ] as const) {
    await openTopic(page, 'Vật lý', topic);
    await page
      .getByRole('tablist', { name: 'Các mô phỏng của bài' })
      .getByRole('tab', { name, exact: true })
      .click();
    await page.locator('.stage__view-switch').getByRole('radio', { name: '3D' }).click();
    const view = page.locator(`.bio3d[data-lesson="${lesson}"]`);
    await expect(view.locator('canvas')).toBeVisible({ timeout: 60_000 });
    await page.getByRole('button', { name: /^Chạy/ }).first().click();
    await expect(page.locator('.stage__hud')).toContainText('Kết thúc', { timeout: 60_000 });
    // The crate's lower edge has reached the tail; the bag stopped after v²/2μg = 2,04 m.
    if (lesson === 'dumpBed')
      await expect
        .poll(async () => (await state(lesson))?.crateEdge, { timeout: 15_000 })
        .toBeCloseTo(0, 1);
    else if (lesson === 'bagSlide')
      await expect
        .poll(async () => (await state(lesson))?.bagX, { timeout: 15_000 })
        .toBeCloseTo(2.04, 1);
    // The front of the cart stands on the finish line: 6 m and 4 m.
    else if (lesson !== 'springLauncher')
      await expect
        .poll(async () => (await state(lesson))?.cartFrontX)
        .toBeCloseTo(lesson === 'coastingCart' ? 6 : 4, 1);
    else {
      // Pushed apart: both carts moved, the spring at its own length, no force left.
      const end = await state(lesson);
      expect(end?.launcherX).toBeLessThan(-0.5);
      expect(end?.toyX).toBeGreaterThan(0.3);
      expect(end?.springLength).toBeCloseTo(end?.naturalLength ?? NaN, 6);
      expect(end?.forceLength).toBe(0);
    }
    await page.screenshot({ path: testInfo.outputPath(`${lesson}-3d.png`) });
  }
  expect(errors).toEqual([]);
});

test('the free-fall, drag, force and energy simulations open from their rows in 3D and run to the end (#454)', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  for (const [topic, name, lesson] of [
    ['Rơi tự do', 'Quả tạ qua vạch màu', 'fallMarker'],
    ['Rơi tự do', 'Hai quả tạ rơi', 'twinDrop'],
    ['Lực cản của chất lưu', 'Quả bóng nổi', 'ballRise'],
    ['Lực cản của chất lưu', 'Diều trong gió', 'kiteBalance'],
    ['Tổng hợp và phân tích lực', 'Hai lực kế', 'ringMeters'],
    ['Công, công suất và hiệu suất', 'Kéo hàng lên dốc bằng tời', 'rampWinch'],
    ['Va chạm đàn hồi và va chạm mềm', 'Hai xe trên đệm khí', 'airTrack'],
  ] as const) {
    await openTopic(page, 'Vật lý', topic);
    await page
      .getByRole('tablist', { name: 'Các mô phỏng của bài' })
      .getByRole('tab', { name, exact: true })
      .click();
    await page.locator('.stage__view-switch').getByRole('radio', { name: '3D' }).click();
    await expect(page.locator(`.bio3d[data-lesson="${lesson}"] canvas`)).toBeVisible({
      timeout: 60_000,
    });
    await page.getByRole('button', { name: /^Chạy/ }).first().click();
    await expect(page.locator('.stage__hud')).toContainText('Kết thúc', { timeout: 60_000 });
  }
  expect(errors).toEqual([]);
});
