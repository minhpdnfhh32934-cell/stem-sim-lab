import { expect, type Page, test } from '@playwright/test';
import { LAUNCHER_HAND as H } from './byHand';
import { Frame, LAUNCHER } from './station';
import { afterFrame, Aim, approach, continueFrom, expectDebug, labSave, use } from './support';

// Phase N, D2 in the real app (Phú): the projectile launcher is carried and set down anywhere, and
// fires from there. Here it is picked up empty from its pad in Kinematics (Phase N11), turned to
// face the room's east wall and set down on the open floor 3.7 m off it; a ball from the cart goes
// in, its cord pulled (Phase N3: by hand, no desk) — the ball meets the wall before it lands,
// bounces off, and where it first touches the floor a line is drawn from the launcher's foot with
// its distance and a red note ("met something before landing"); the run's record is flagged; the
// next ball loaded is the next run (the landing goes with the last). Continued from a save beside
// the launcher (the game's own load path).

const STATION = LAUNCHER.id;
/**
 * Where it is set down, facing east (+x: its frame's +x is the way it fires): on the open floor
 * across the lane from the east wall, 3.7 m off, clear of the cart and the teacher's bench.
 */
const EAST_WALL_X = 5;
const SPOT = new Frame(EAST_WALL_X - 3.7, LAUNCHER.frame.z - 4, 0);
const AT_SPOT = (lx: number, y: number, lz: number) => SPOT.at(lx, y, lz);
/** Beside the launcher on its pad (its west side, the lane's): it is picked up from there. */
const BESIDE = LAUNCHER.floor(0, -1.1);
/** Behind the set-down launcher and to its side: a ball is loaded from there. */
const LOAD_FROM = SPOT.floor(-0.8, 0.7);

async function expectStation(page: Page, pattern: string) {
  await expectDebug(page, 'Station', `${STATION} ${pattern}`, 30_000);
}

test('projectile launcher carried anywhere: fired at a wall, the landing drawn with a red note', async ({
  page,
}) => {
  test.setTimeout(360_000);
  const errors = await continueFrom(page, labSave([BESIDE.x, 0, BESIDE.z], H.launcher));
  const aim = new Aim(page);
  await aim.sync();

  // 1. Picked up empty (E), from its side: it is held facing the way the player looks.
  await approach(page, aim, BESIDE.x, BESIDE.z);
  await use(page, aim, H.launcher, STATION, 'Grab');
  await expectDebug(page, 'Holding', STATION);

  // 2. Turned to face east with the view (yaw −π/2), carried across the room and set down on the
  // floor at the aim (E), from 1 m before the spot (1.9 m from the eye: within the 2.2 m reach;
  // from 0.5 m, the launcher held out before the player has no room to be set down).
  await aim.to(-Math.PI / 2, -0.5);
  const before = SPOT.floor(-1, 0);
  await approach(page, aim, before.x, before.z, 0.15);
  await aim.at(AT_SPOT(0, 0, 0));
  await expect(page.locator('.hud-prompt')).toContainText('Set down');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectDebug(page, 'Holding', '—');

  // 3. A ball from the cart, into the launcher where it stands now.
  await approach(page, aim, H.atCart.x, H.atCart.z);
  await use(page, aim, H.ball, LAUNCHER.piece('ball-2'), 'Grab');
  await expectDebug(page, 'Holding', LAUNCHER.piece('ball-2'));
  await approach(page, aim, LOAD_FROM.x, LOAD_FROM.z);
  await use(page, aim, AT_SPOT(0, 0.2, 0), STATION, 'Load into the launcher');
  await expectDebug(page, 'Holding', '—');
  await expectStation(page, 'configured .* step');

  // 4. Its cord pulled (E on it): no refusal for its range (D2); it flies east into the wall.
  await use(page, aim, AT_SPOT(0, 0.2, 0), STATION, 'Pull the cord');
  await expectStation(
    page,
    String.raw`completed .* landed=\d+\.\d{3} \[collided\]( \[height\])? step`,
  );
  // The notice of the red note (a warning toast, shown a few seconds).
  await expect(
    page.locator('.hud-toast').filter({ hasText: 'met something before it landed' }).first(),
  ).toBeVisible();
  // The landing is drawn: look at where it is (beyond the launcher, towards the wall).
  await aim.at(AT_SPOT(1.5, 0, 0));
  await page.waitForTimeout(500);
  await page.keyboard.press('F3');
  await page.screenshot({ path: 'test-results/projectile-landing-collided.png' });
  await page.keyboard.press('F3');

  // 5. By hand no RESET: the next ball from the cart loaded starts afresh — the landing goes with
  // the last run, which the history keeps.
  const ball3 = H.balls[2]!;
  await approach(page, aim, ball3[0], H.atCart.z);
  await use(page, aim, ball3, LAUNCHER.piece('ball-3'), 'Grab');
  await approach(page, aim, LOAD_FROM.x, LOAD_FROM.z);
  await use(page, aim, AT_SPOT(0, 0.2, 0), STATION, 'Load into the launcher');
  await expectStation(page, 'configured .* step');
  await expect(page.locator('.debug-text')).not.toContainText('landed=');
  expect(errors).toEqual([]);
});
