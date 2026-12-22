import { expect, type Page, test } from '@playwright/test';
import { squareHeld, take, wingHand } from './byHand';
import { continueInto, sceneSave } from './saves';
import { OHM, WING_SCENE } from './station';
import { afterFrame, Aim, expectDebug, handsFree, shot, type Vec3 } from './support';

// Owner's feedback (2026-12-04) in the real app, on Ohm's law (Phase N11: its bench in Electricity,
// its mat at work on it): the baseboard taken from its shelf OL beside the bench (OL2), squared to the mat and set down on the floor by
// the bench (E: "Set down", not a drop); E on the mat opens the assembly view: the coach shows the
// first time in the save (its "Got it" puts it away); the next action names the baseboard; its tile
// in the tray is marked; dragged from the tray onto its place (named on the model) and let go, it
// is fitted ("Fitted", the column marks it). A drag across the column selects no text. Points of
// the bench's frame (e2e/station.ts).

const BOARD = OHM.piece('ohm-baseboard');
const AT_BENCH = OHM.stand;
/** The mat's free front-right corner (ohms-law.spec's T.mat). */
const MAT: Vec3 = OHM.at(0.5, 0.91, 0.383);
/** On the floor before the bench, 0.6 m from the mat's box: by it. */
const BY_THE_MAT: Vec3 = OHM.at(0.1, 0, 0.983);
const SAVE = sceneSave(WING_SCENE, [AT_BENCH.x, 0, AT_BENCH.z], MAT);

/** The baseboard from its shelf beside the bench into the hands, back at the bench. */
async function fetchBoard(page: Page, aim: Aim) {
  await take(page, aim, wingHand(OHM, MAT), BOARD);
}

test('assembly by drag and drop: bring the piece, open the view, drag it onto its place', async ({
  page,
}) => {
  test.setTimeout(420_000);
  const errors = await continueInto(page, SAVE);
  const aim = new Aim(page);
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  await handsFree(page);

  // 1. Fetched, squared to the mat (either way along), set down on the floor by the bench.
  await fetchBoard(page, aim);
  await aim.at(MAT);
  await squareHeld(page, BOARD, OHM.frame.degrees, true);
  await aim.at(BY_THE_MAT);
  await expect(page.locator('.hud-prompt')).toContainText('Set down');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectDebug(page, 'Holding', '—');
  await page.waitForTimeout(800);

  // 2. E on the mat: the assembly view; the coach the first time; the next action, the tray.
  await aim.at(MAT);
  await expect(page.locator('.hud-prompt')).toContainText('Assemble');
  await page.keyboard.press('e');
  await afterFrame(page);
  const view = page.locator('.assembly');
  await expect(view).toBeVisible();
  const coach = view.locator('.assembly-coach');
  await expect(coach).toBeVisible();
  await expect(coach).toContainText('Drag a piece from the tray onto the lit place');
  await expect(view.locator('.assembly-next')).toContainText(
    'Drag the Circuit baseboard from the tray onto its lit place.',
  );
  const tile = view.locator('.assembly-tile.next');
  await expect(tile).toContainText('Circuit baseboard');
  await page.waitForTimeout(1000); // the close-up framed
  await shot(page, 'assembly-dnd-coach');
  await coach.getByRole('button', { name: 'Got it' }).click();
  await expect(coach).toBeHidden();

  // 3. Dragged from the tray onto its place (named on the model), let go: fitted.
  const pin = view.locator('.assembly-pin');
  await expect(pin).toBeVisible();
  const p = (await pin.boundingBox())!;
  const place = { x: p.x - 12, y: p.y + 30 }; // the pin stands 12 px right, 30 px above its place
  const t = (await tile.boundingBox())!;
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
  await page.mouse.down();
  await page.mouse.move(place.x, place.y, { steps: 12 });
  await afterFrame(page);
  await expect(view).toHaveClass(/dragging/);
  await expect(view.locator('.assembly-hint')).toContainText('Let go on the lit place');
  await shot(page, 'assembly-dnd-dragging');
  await page.mouse.up();
  await afterFrame(page);
  await expect(view.locator('.assembly-flag')).toHaveText('Fitted');
  await expect(
    view.locator('.assembly-row.mark-fitted', { hasText: 'Circuit baseboard' }),
  ).toBeVisible();
  await expectDebug(page, 'Holding', '—');
  // No page text selected by the drags (owner's feedback: dragging highlighted the text).
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('');
  await shot(page, 'assembly-dnd-fitted');

  // 4. A drag across the column (an orbit that leaves the stage) selects nothing either.
  const stage = (await view.locator('.assembly-stage').boundingBox())!;
  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 3);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width + 200, stage.y + stage.height / 3, { steps: 8 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('');
  await page.keyboard.press('Escape');
  await expect(view).toBeHidden();
  expect(errors).toEqual([]);
});
