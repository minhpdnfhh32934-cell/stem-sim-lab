declare const process: { env: Record<string, string | undefined> };
import { expect, test, type Page } from '@playwright/test';
import { openLab } from './nav';

/**
 * "Từ tế bào đến DNA": six zoom levels, each with a scale bar to scale and its Science Card.
 * "Phóng to" glides into the ring around the next level's spot while a chip says the picture is
 * not to scale, then the next level replaces the scene; with reduced motion it steps at once.
 * The 2D picture has the same levels. WebGL runs in software (SwiftShader), never on the GPU
 * (see mitosis3d.spec.ts).
 */
test.use({
  launchOptions: {
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  },
});

interface ZoomState {
  level: string;
  barNm: number;
  unitNm: number;
  named: string[];
  spot: boolean;
}
interface Hook {
  frames(): number;
  moving(): boolean;
  state(): ZoomState | null;
}
const hook = (page: Page) =>
  page.evaluate(() => {
    const h = (window as unknown as { __simlabBio3d?: Hook }).__simlabBio3d;
    return h ? { frames: h.frames(), state: h.state() } : null;
  });

async function openZoom(page: Page, errors: string[], fontScale = 1): Promise<void> {
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript((scale) => {
    localStorage.setItem(
      'stemsim.perf',
      JSON.stringify({ state: { preference: 'medium', benchmark: null }, version: 1 }),
    );
    if (scale !== 1)
      localStorage.setItem(
        'stemsim.settings',
        JSON.stringify({ state: { fontScale: scale }, version: 2 }),
      );
  }, fontScale);
  await openLab(page);
  await page.getByRole('radio', { name: 'Sinh học' }).click();
  await page.getByRole('button', { name: 'Từ tế bào đến DNA', exact: true }).click();
  // The first open of the 3D view: on a busy machine the dev server was still sending Zoom3DView,
  // Bio3DView and three.js 39 s after the click (trace, 01/12/2026), past the tests' 30 s wait.
  // Only this wait for the dev server grows; nothing the tests check changes.
  await expect(page.locator('.bio3d[data-lesson="cellToDna"] canvas')).toBeVisible({
    timeout: 60_000,
  });
  // The time bar goes down by itself (#495): these tests start at the first level, standing still.
  await page.locator('.timeline').getByRole('button', { name: 'Đặt lại (R)' }).click();
}

test('cell → DNA 3D: six levels, scale bars and the not-to-scale glide', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  await openZoom(page, errors);
  const view = page.locator('.bio3d[data-lesson="cellToDna"]');
  await expect(view.locator('canvas')).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await hook(page))?.frames ?? 0).toBeGreaterThan(0);
  await expect(view.getByText('Cấp 1/6 · Tế bào nhân thực')).toBeVisible();
  // Level 1: the 5 µm bar (a page label of the scene) and the nucleus at its printed size.
  await expect.poll(async () => (await hook(page))?.state?.level).toBe('cell');
  expect((await hook(page))?.state?.barNm).toBe(5000);
  await expect(view.locator('.bio3d__labels').getByText('5 µm', { exact: true })).toBeVisible();
  await expect(view.getByText('Đường kính nhân ≈ 5 µm')).toBeVisible();
  // The Science Card of the level.
  await expect(page.getByText('Tế bào nhân thực — cấp 1/6')).toBeVisible();

  // "Phóng to": the chip says "not to scale" while the camera glides, then level 2.
  // The page itself watches for the chip from before the click: drawn in software, the click came
  // back after 1.3 s (trace, 29/12/2026), the 700 ms glide and its chip already over.
  await page.evaluate(() => {
    const w = window as unknown as { __chipSeen?: boolean };
    new MutationObserver((_, observer) => {
      const chip = [...document.querySelectorAll('.bio3d[data-lesson="cellToDna"] *')].find(
        (e) => e.textContent === 'Chuyển cảnh giữa hai cấp — không theo tỉ lệ',
      );
      // As strict as `toBeVisible`: not `visibility: hidden`, and a box with a size.
      const box = chip?.getBoundingClientRect();
      if (!chip?.checkVisibility({ visibilityProperty: true }) || !box?.width || !box.height)
        return;
      w.__chipSeen = true;
      observer.disconnect();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  const zoomIn = view.getByRole('button', { name: 'Phóng to' });
  await zoomIn.click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __chipSeen?: boolean }).__chipSeen))
    .toBe(true);
  await expect(view.getByText('Cấp 2/6 · Nhân tế bào')).toBeVisible();
  await expect.poll(async () => (await hook(page))?.state?.level).toBe('nucleus');
  await expect(view.getByText('Chuyển cảnh giữa hai cấp — không theo tỉ lệ')).toHaveCount(0);
  expect((await hook(page))?.state?.barNm).toBe(1000);

  // Every level from the inspector: its own bar, and the last one has no next spot.
  const bars: Record<string, [number, string]> = {
    chromosome: [500, '500 nm'],
    fibre: [100, '100 nm'],
    nucleosome: [10, '10 nm'],
    dna: [1, '1 nm'],
  };
  const panel = page.getByRole('group', { name: 'Sáu cấp phóng to' });
  const names = ['3. NST kép ở kì giữa', '4. Sợi nhiễm sắc 10 nm và khung NST', '5. Nucleosome'];
  for (const [i, id] of ['chromosome', 'fibre', 'nucleosome', 'dna'].entries()) {
    const label = i < 3 ? names[i] : '6. Chuỗi xoắn kép B-DNA';
    await panel.getByRole('button', { name: new RegExp(`^${label ?? ''}`) }).click();
    await expect.poll(async () => (await hook(page))?.state?.level).toBe(id);
    const [nm, text] = bars[id] ?? [0, ''];
    expect((await hook(page))?.state?.barNm).toBe(nm);
    await expect(view.locator('.bio3d__labels').getByText(text, { exact: true })).toBeVisible();
  }
  expect((await hook(page))?.state?.spot).toBe(false);
  await expect(zoomIn).toBeDisabled();
  // The fibre level's card says why there is no 30 nm level (debated); in Basic mode it sits
  // under the card's "Xem thêm".
  await panel.getByRole('button', { name: /^4\. / }).click();
  await expect(page.getByText(/còn được tranh luận nên hình không vẽ/)).toHaveCount(1);

  // 1366×768: no horizontal scroll; the zoom buttons are full targets.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1366);
  const box = await view.getByRole('button', { name: 'Thu nhỏ' }).boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
  expect(errors).toEqual([]);
});

test('cell → DNA: reduced motion steps at once; the 2D picture has the same levels', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openZoom(page, errors);
  const view = page.locator('.bio3d[data-lesson="cellToDna"]');
  await expect(view.locator('canvas')).toBeVisible({ timeout: 30_000 });
  await view.getByRole('button', { name: 'Phóng to' }).click();
  // No glide, so no not-to-scale moment: the next level at once.
  await expect.poll(async () => (await hook(page))?.state?.level).toBe('nucleus');
  await expect(view.getByText('Chuyển cảnh giữa hai cấp — không theo tỉ lệ')).toHaveCount(0);

  // The learner's 2D choice: the canvas picture, the same level and buttons.
  await view.getByRole('radio', { name: '2D' }).click();
  const flat = page.locator('.zoom2d');
  await expect(flat.locator('canvas')).toBeVisible();
  await expect(flat.getByText('Cấp 2/6 · Nhân tế bào')).toBeVisible();
  await flat.getByRole('button', { name: 'Phóng to' }).click();
  await expect(flat.getByText('Cấp 3/6 · NST kép ở kì giữa')).toBeVisible();
  await expect(flat.getByText(/Thước tỉ lệ dài đúng 500 nm/)).toBeVisible();
  await flat.getByRole('button', { name: 'Thu nhỏ' }).click();
  await expect(flat.getByText('Cấp 2/6 · Nhân tế bào')).toBeVisible();
  // Back to 3D for the next tests on this machine (the choice is remembered per device).
  await flat.getByRole('radio', { name: '3D' }).click();
  await expect(view.locator('canvas')).toBeVisible({ timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('cell → DNA 3D: the time bar goes down to the double helix by itself', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  await openZoom(page, errors);
  const view = page.locator('.bio3d[data-lesson="cellToDna"]');
  const bar = page.locator('.timeline');
  await bar.getByRole('button', { name: 'Chạy (Space)' }).click();
  await expect(view.getByText(/^Cấp 2\/6/)).toBeVisible({ timeout: 40_000 });
  await expect.poll(async () => (await hook(page))?.state?.level).toBe('nucleus');
  await bar.getByRole('button', { name: 'Bước tiếp theo (.)' }).click();
  await expect(view.getByText(/^Cấp 3\/6/)).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Chạy (Space)' })).toBeVisible();
  await bar.getByRole('slider').press('End');
  await expect.poll(async () => (await hook(page))?.state?.level).toBe('dna');
  expect(errors).toEqual([]);
});

for (const fontScale of [1, 1.4])
  test(`cell → DNA 3D: the glide is never cut short by a resize (font ${String(fontScale * 100)} %)`, async ({
    page,
  }) => {
    // Review of PR #111: a "not to scale" chip that wrapped the top bar resized a HUD inset
    // mid-glide, and the camera jumped to the spot instead of gliding.
    test.setTimeout(120_000);
    const errors: string[] = [];
    await openZoom(page, errors, fontScale);
    const view = page.locator('.bio3d[data-lesson="cellToDna"]');
    await expect(view.locator('canvas')).toBeVisible({ timeout: 30_000 });
    const panel = page.getByRole('group', { name: 'Sáu cấp phóng to' });
    for (const n of [3, 4]) {
      await panel.getByRole('button', { name: new RegExp(`^${String(n)}\\. `) }).click();
      await expect(view.getByText(new RegExp(`^Cấp ${String(n)}/6`))).toBeVisible();
      await expect
        .poll(async () => (await hook(page))?.state?.level)
        .toBe(n === 3 ? 'chromosome' : 'fibre');
      const top = view.locator('.bio3d__top');
      const before = (await top.boundingBox())?.height ?? 0;
      // The page notes every frame while the not-to-scale chip shows: on a busy machine a round
      // trip after the click came after the 700 ms glide, when the camera's move had not yet seen
      // its end but the chip was gone (01/12/2026).
      await page.evaluate(() => {
        const w = window as unknown as {
          __simlabBio3d?: Hook;
          __glide?: { moving: number; still: number; tops: number[] };
        };
        const glide = { moving: 0, still: 0, tops: [] as number[] };
        w.__glide = glide;
        const until = performance.now() + 20_000;
        const tick = () => {
          const v = document.querySelector('.bio3d[data-lesson="cellToDna"]');
          if (v?.textContent.includes('Chuyển cảnh giữa hai cấp — không theo tỉ lệ')) {
            if (w.__simlabBio3d?.moving()) glide.moving++;
            else glide.still++;
            glide.tops.push(v.querySelector('.bio3d__top')?.getBoundingClientRect().height ?? 0);
          }
          if (performance.now() < until) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await view.getByRole('button', { name: 'Phóng to' }).click();
      await expect(view.getByText(new RegExp(`^Cấp ${String(n + 1)}/6`))).toBeVisible();
      const glide = await page.evaluate(
        () =>
          (window as unknown as { __glide: { moving: number; still: number; tops: number[] } })
            .__glide,
      );
      // While the chip showed the camera glided (a resize would have ended the glide at once and
      // left the chip over a still camera; one edge frame is allowed), and the top bar kept its
      // height.
      expect(glide.moving).toBeGreaterThan(0);
      expect(glide.still).toBeLessThanOrEqual(1);
      for (const h of glide.tops) expect(h).toBeCloseTo(before, 0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      1366,
    );
    expect(errors).toEqual([]);
  });
