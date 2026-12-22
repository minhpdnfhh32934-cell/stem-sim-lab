import { expect, test } from '@playwright/test';
import { LAUNCHER_HAND } from './byHand';
import { LAUNCHER } from './station';
import { Aim, continueFrom, expectDebug, labSave, shot, type Vec3 } from './support';

// The Explain view (Phase X, Phú 2026-11-08): by a station, H glides the camera close to its
// apparatus, names its parts and shows its principle step by step; H or Esc closes it, without
// pausing. Only while the apparatus (or its bench) is looked at is H offered. The hub's teacher
// will drive the same view. Since Phase N11 by the projectile launcher on its pad in Kinematics
// (the pendulum it used is parked with the old hall): its parts are its own (no piece to fit).

const APPARATUS: Vec3 = LAUNCHER_HAND.launcher;
const STAND: Vec3 = [LAUNCHER.stand.x, 0, LAUNCHER.stand.z];

test('by the launcher, H explains it: close view, its parts named, steps, closed by H and Esc', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors = await continueFrom(page, labSave(STAND, APPARATUS));
  await expectDebug(page, 'Room', LAUNCHER.room);
  const hint = page.locator('.explain-hint');
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('Explain this experiment');

  await page.keyboard.press('h');
  const panel = page.locator('.explain-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.explain-title')).toHaveText('Projectile motion');
  await expect(panel.locator('.explain-count')).toHaveText('Step 1 of 6');
  // The parts of step 1 are lit — all four, the launcher's own — and every one's label is on the
  // screen (none is a piece left on its shelf).
  await expect(page.locator('.explain-tag:not(.hidden)')).toHaveCount(4);
  await expect(page.locator('.explain-tag.hidden')).toHaveCount(0);
  await expect(page.locator('.explain-tag.lit')).toHaveCount(4);
  await expect(page.locator('.explain-tag.lit', { hasText: 'Launcher barrel' })).toBeVisible();
  await page.waitForTimeout(800); // the camera's glide
  await shot(page, 'explain-launcher');

  await page.keyboard.press('ArrowRight');
  await expect(panel.locator('.explain-count')).toHaveText('Step 2 of 6');
  await panel.getByRole('button', { name: 'Next →' }).click();
  await expect(panel.locator('.explain-count')).toHaveText('Step 3 of 6');

  // Esc closes it, and does not pause.
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expectDebug(page, 'Phase', 'playing');
  await page.keyboard.press('h');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.explain-count')).toHaveText('Step 1 of 6');
  await page.keyboard.press('h');
  await expect(panel).toBeHidden();

  // Looking away from it: no hint, and H opens nothing (Phú, 2026-11-09: only when looked at).
  const aim = new Aim(page);
  await aim.sync();
  await aim.to(aim.yaw + Math.PI, 0);
  await expect(hint).toBeHidden();
  await page.keyboard.press('h');
  await expect(page.locator('.hud-toast', { hasText: 'Look at an experiment' })).toBeVisible();
  await expect(panel).toBeHidden();
  // Back on it: the hint again.
  await aim.at(APPARATUS);
  await expect(hint).toBeVisible();
  expect(errors).toEqual([]);
});
