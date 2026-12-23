import { expect, type Page, test } from '@playwright/test';
import { aimAtBox, type HandStation, pieceFor, squareHeld, take, turn, wingHand } from './byHand';
import { RIPPLE } from './station';
import {
  afterFrame,
  Aim,
  approach,
  continueFrom,
  expectDebug,
  handsFree,
  labSave,
  openResults,
  use,
  type Vec3,
} from './support';

// Phase N5-B in the real app: the ripple tank by hand (its desk, dials, buttons, display and monitor
// gone), since N11 phase 3 (2026-12-15) at work on its own bench in the ripple darkroom of the
// Oscillations & Waves room, its pieces on shelf RT beside it (RT1–RT3: the piece taken with E).
// Moved here from optics-booth.spec, where it was parked with the old hall's booth. Continue from
// a save before its board in the darkroom and read it; fetch each piece from its shelf and fit it
// aimed at the tank (its step decides where), squared to the tank first; level the tank (the foot,
// G), turn the vibrator to 25 Hz (E on its knob), switch it on (E on its rocker), read the maxima
// on the ruler (E). Written blind (no Playwright on the building machine): points from the tank's
// mounts in its frame as it stands at work (e2e/station.ts `RIPPLE`, its local +z towards the
// player) and the stock's own layout.

const STATION_ID = RIPPLE.id;
const piece = (name: string) => RIPPLE.piece(`ripple-${name}`);
/** A point of the ripple tank from its box centre, as it stands at work. */
const on = (x: number, y: number, z: number): Vec3 => RIPPLE.onApparatus(x, y, z);
const STATION: HandStation = wingHand(RIPPLE, on(-0.3, -0.1, 0.27)); // the base's front, left of the tank
const SAVE = labSave([RIPPLE.boardStand.x, 0, RIPPLE.boardStand.z], RIPPLE.board);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

/**
 * Phase N8d: a piece fetched, squared to the tank's heading `yaw` (°; `either`: half a turn off
 * too) with the wheel, aimed at the tank again and fitted (E): a piece that goes in any way sits as
 * it was held, so it is squared too, for this spec's points to be on it.
 */
async function fitSquare(page: Page, aim: Aim, entityId: string, yaw: number, either = false) {
  const id = await take(page, aim, STATION, entityId);
  await squareHeld(page, id, yaw, either);
  await aim.at(STATION.fitAt);
  await expect(page.locator('.hud-prompt')).toContainText('Fit the');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectDebug(page, 'Holding', '—');
  await handsFree(page); // fitted with both hands: they come back first
}

test('the ripple tank by hand in its darkroom: from shelf RT; level; 25 Hz; switch on; the maxima', async ({
  page,
}) => {
  test.setTimeout(1_800_000); // five walks to its shelf at SwiftShader's frame rate
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(page, 'idle frequency=20 sourceSeparation=0.06');
  await use(page, aim, RIPPLE.board, RIPPLE.boardId, 'Inspect');
  // Phase N8d: the vibrator, the dipper bar and the ruler go on either way along the tank
  // (`symmetric`; across is refused), the foot and the lamp any way (`any`).
  const tankYaw = RIPPLE.frame.degrees;
  for (const name of ['foot', 'vibrator', 'dippers-6', 'strobe', 'ruler']) {
    await fitSquare(page, aim, piece(name), tankYaw, name !== 'vibrator');
  }
  await approach(page, aim, RIPPLE.stand.x, RIPPLE.stand.z);
  // The foot turned down a full turn (G), the tank level; the vibrator's knob to 25 Hz (E on its
  // knob), then switched on (E on its rocker).
  await turn(page, aim, on(0.38, -0.1175, 0.22), pieceFor(page, piece('foot')), 'g', 4);
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not level']);
  await aimAtBox(page, aim, piece('vibrator'), 'turn-up');
  await expectDebug(page, 'Focus', pieceFor(page, piece('vibrator')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Vibrator (ripple tank) up');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, 'configured frequency=25');
  await aimAtBox(page, aim, piece('vibrator'), 'switch-on');
  await expectDebug(page, 'Focus', pieceFor(page, piece('vibrator')));
  await expect(page.locator('.hud-prompt')).toContainText('Switch on the Vibrator');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, 'completed', 60_000);
  // The ruler's right end, clear of the dipper bar hanging over its middle (0.12 m wide): aimed at
  // its middle, E met the dippers (GPU 2026-12-04). The view taken from the panel again first.
  await aim.sync();
  await approach(page, aim, RIPPLE.stand.x, RIPPLE.stand.z);
  const panel = await openResults(
    page,
    aim,
    on(0.11, -0.0215, -0.08),
    pieceFor(page, piece('ruler')),
  );
  await expect(panel.locator('tr[data-result="maximaSpan"]')).toBeVisible();
  await expect(panel.locator('tr[data-result="waveSpeed"]')).toBeVisible();
  expect(errors).toEqual([]);
});
