import { expect, test } from '@playwright/test';
import { NEWTON, onTrack } from './station';
import {
  afterFrame,
  Aim,
  continueFrom,
  expectDebug,
  handsFree,
  labSave,
  type Vec3,
} from './support';

// Phase N8b in the real app: Newton's second law's air track gets what Ohm's law got in N8a. The
// player stands before the track (since Phase N11 at work on its own bench), empty-handed. E
// on the track offers Assemble: the split screen opens with the column — its name, purpose,
// specifications, the pieces (all missing), the adjustments and their standards (the bubble, gate
// A's mark); the completed model is shown and put away; Esc leaves without the pause menu. No Run
// or Reset button: RUN is letting go of the glider (newton.spec).

const STATION = NEWTON.id;
/** The track's beam towards its far end, clear of every socket (newton.spec's BEAM). */
const BEAM: Vec3 = onTrack(1.15, 0.06, 0.03);
/** Before the track (newton.spec's AT_TRACK), facing its beam. */
const AT_TRACK = NEWTON.floor(0, 1.633);
const SAVE = labSave([AT_TRACK.x, 0, AT_TRACK.z], BEAM);

test('the assembly view at the air track: its column from its data', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  await handsFree(page);

  // 1. E on the track: Assemble (G grabs it).
  await aim.at(BEAM);
  await expectDebug(page, 'Focus', STATION);
  const prompt = page.locator('.hud-prompt');
  await expect(prompt).toContainText('Assemble');
  await page.keyboard.press('e');
  await afterFrame(page);

  // 2. The column: purpose, specifications, the pieces missing, the standards.
  const view = page.locator('.assembly');
  await expect(view).toBeVisible();
  // The coach, the first time the view opens in a save (owner's feedback 2026-12-04): put away.
  const coach = view.locator('.assembly-coach');
  await expect(coach).toBeVisible();
  await coach.getByRole('button', { name: 'Got it' }).click();
  await expect(coach).toBeHidden();
  const column = view.locator('.assembly-column');
  await expect(column).toContainText('To find how the acceleration a of a glider');
  await expect(column).toContainText('Specifications');
  await expect(column).toContainText('0.2 kg; +0.1 kg a pair of slotted masses');
  await expect(column.locator('.assembly-row.mark-missing').first()).toBeVisible();
  await expect(column).toContainText(
    'Bubble centred: within a quarter turn of the foot (±0.25 mm)',
  );
  await expect(column).toContainText('On its 0.20 m mark, within ±3 mm');

  // 3. The completed model, and back; Esc leaves (no pause menu).
  const toggle = view.locator('.assembly-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await expect(view).toBeHidden();
  await expect(page.locator('.pause')).toBeHidden();
  expect(errors).toEqual([]);
});
