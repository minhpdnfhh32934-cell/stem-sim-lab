import { expect, test } from '@playwright/test';
import { continueInto, sceneSave } from './saves';
import { OHM, WING_SCENE } from './station';
import { afterFrame, Aim, expectDebug, handsFree, type Vec3 } from './support';

// Phase N8a in the real app, piloted on Ohm's law: the assembly view and the inspect window. The
// player stands at Ohm's law's bench (Phase N11: in Electricity, its mat at work on it), with
// empty hands. E on the mat set down offers Assemble: the split screen opens — the close-up on the
// left (no crosshair), the column on the right with its name, purpose, specifications, pieces (all
// missing), steps, adjustments and their standards, and notices; the completed model shown and
// put away (the toggle, then Esc); Esc leaves. G grabs the mat (Assemble took E); F opens its
// inspect window (what it is, what it does, how it is used, its specifications); F closes it, Esc
// too; E sets the mat down again. Points of the bench's frame (e2e/station.ts).

const ROOM = OHM.room;
const STATION = OHM.id;
/** Before the bench, the work position on it (ohms-law.spec's stand). */
const AT_BENCH = OHM.stand;
/** The mat's free front-right corner (ohms-law.spec's T.mat). */
const MAT: Vec3 = OHM.at(0.5, 0.91, 0.383);
const SAVE = sceneSave(WING_SCENE, [AT_BENCH.x, 0, AT_BENCH.z], MAT);

test('the assembly view and the inspect window at Ohm’s law’s bench', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = await continueInto(page, SAVE);
  const aim = new Aim(page);
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  await expectDebug(page, 'Room', ROOM);
  await handsFree(page);

  // 1. E on the mat: Assemble (G grabs it now).
  await aim.at(MAT);
  await expectDebug(page, 'Focus', STATION);
  const prompt = page.locator('.hud-prompt');
  await expect(prompt).toContainText('Assemble');
  await expect(prompt).toContainText('Grab');
  await page.keyboard.press('e');
  await afterFrame(page);

  // 2. The split screen: the column, everything about the apparatus.
  const view = page.locator('.assembly');
  await expect(view).toBeVisible();
  // The coach, the first time the view opens in a save (owner's feedback 2026-12-04): put away.
  const coach = view.locator('.assembly-coach');
  await expect(coach).toBeVisible();
  await coach.getByRole('button', { name: 'Got it' }).click();
  await expect(coach).toBeHidden();
  await expect(page.locator('.hud-crosshair')).toBeHidden();
  const column = view.locator('.assembly-column');
  await expect(column.locator('.assembly-title')).toHaveText(
    "Ohm's law: series and parallel resistors",
  );
  await expect(column).toContainText('To measure the voltage U');
  await expect(column).toContainText('Specifications');
  await expect(column.locator('.assembly-row.mark-missing')).toHaveCount(7);
  await expect(column).toContainText('Needle on 0, within ±0.25 of a division');
  await expect(column).toContainText('Nothing to note.');
  await expect(view.locator('.assembly-hint')).toContainText('Drag: turn the view');
  // In the window: no page scroll, the column inside it.
  const box = await column.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(1281);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  // A drag on the stage turns the close-up (nothing breaks; the view stays open).
  const stage = view.locator('.assembly-stage');
  const sb = (await stage.boundingBox())!;
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await page.mouse.down();
  await page.mouse.move(sb.x + sb.width / 2 + 120, sb.y + sb.height / 2 + 30, { steps: 6 });
  await page.mouse.up();
  await page.mouse.wheel(0, 200); // empty hands: zoom
  await afterFrame(page);
  await expect(view).toBeVisible();

  // 3. The completed model, and back (the toggle, then Esc).
  const toggle = view.locator('.assembly-toggle');
  await expect(toggle).toHaveText('View the completed model');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toHaveText('Back to assembling');
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(view).toBeVisible(); // Esc put the model away, the view stays

  // 4. Esc leaves (no pause menu).
  await page.keyboard.press('Escape');
  await expect(view).toBeHidden();
  await expect(page.locator('.pause')).toBeHidden();

  // 5. G grabs the mat; F opens its inspect window; F closes it, then again with Esc.
  await page.locator('.viewport').click(); // the mouse captured again
  await aim.at(MAT);
  await expectDebug(page, 'Focus', STATION);
  await page.keyboard.press('g');
  await afterFrame(page);
  await expectDebug(page, 'Holding', STATION);
  await page.keyboard.press('f');
  const inspect = page.locator('.inspect');
  await expect(inspect).toBeVisible();
  await expect(inspect.locator('.inspect-title')).toHaveText('Circuit work position');
  await expect(inspect).toContainText('What it is');
  await expect(inspect).toContainText('An insulating rubber mat');
  await expect(inspect).toContainText('How it is used');
  await expect(inspect.locator('.inspect-specs')).toContainText('1.3 × 0.6 m');
  const model = (await inspect.locator('.inspect-model').boundingBox())!;
  await page.mouse.move(model.x + model.width / 2, model.y + model.height / 2);
  await page.mouse.down();
  await page.mouse.move(model.x + model.width / 2 + 80, model.y + model.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press('f');
  await expect(inspect).toBeHidden();
  await expectDebug(page, 'Holding', STATION); // still in hand
  await page.keyboard.press('f');
  await expect(inspect).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(inspect).toBeHidden();
  await expect(page.locator('.pause')).toBeHidden();

  // 6. Set down again where it was (E at the bench: it snaps to the work position).
  await page.locator('.viewport').click();
  await aim.at(MAT);
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectDebug(page, 'Holding', '—');
  expect(errors).toEqual([]);
});
