import { expect, type Page, test } from '@playwright/test';
import { TOWER_HAND } from './byHand';
import { continueFrom, labSave, type Vec3, walkUntil } from './support';

// Cached shadow maps (render/shadowCache.ts, Phú 2026-11-08: "less load, the same quality"): the
// room lights' maps are drawn again only when something they show moves, not every frame.
// 2026-12-14 (N11): in Kinematics before the drop tower. The old spot, [-3, 0, 0], is the wing's
// gallery since Phase N11, lit by no light that casts a shadow, so walking there drew no map.

const STAND: Vec3 = [TOWER_HAND.stand.x, 0, TOWER_HAND.stand.z];
const LOOK: Vec3 = TOWER_HAND.column;
const away = ([x, , z]: Vec3) => Math.hypot(x - STAND[0], z - STAND[2]);

const drawn = async (page: Page) =>
  Number(/Shadow maps:\s+(\d+)/.exec(await page.locator('.debug-text').innerText())?.[1] ?? NaN);

test('standing still the lab draws no shadow map; walking draws them again', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem('simlab.settings.graphics', 'medium'));
  const errors = await continueFrom(page, labSave(STAND, LOOK));
  // Settled: the warm-up over (it draws the maps again after each batch) and the rooms asleep.
  let last = -1;
  await expect
    .poll(
      async () => {
        const now = await drawn(page);
        const settled = now === last;
        last = now;
        return settled;
      },
      { timeout: 60_000, intervals: [1500] },
    )
    .toBe(true);
  const still = await drawn(page);
  await page.waitForTimeout(3000);
  const after = await drawn(page);
  test.info().annotations.push({ type: 'shadows', description: `still: ${still} → ${after}` });
  expect(after).toBe(still);

  await walkUntil(page, 's', (p) => away(p) >= 1.5);
  const walked = await drawn(page);
  test.info().annotations.push({ type: 'shadows', description: `walked: ${after} → ${walked}` });
  expect(walked).toBeGreaterThan(after);
  expect(errors).toEqual([]);
});
