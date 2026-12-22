import { expect, type Page, test } from '@playwright/test';
import {
  drag,
  fitHeld,
  pieceFor,
  putBack,
  squareHeld,
  take,
  TOWER_HAND as T,
  wingHand,
} from './byHand';
import { readBoard, TOWER } from './station';
import { Aim, approach, continueFrom, expectDebug, labSave, shot, use, type Vec3 } from './support';

// Phase N3 in the real app: free fall by hand at the drop tower, since Phase N11 on its own floor
// bay in Kinematics with its parts on shelf FF beside it. Continue from a save before the tower,
// read its board; each piece from its shelf (the electromagnet and the drop ball on FF3, the light
// gate on FF2 and the timer on FF1, whichever the shelf hands out — pieces are interchangeable: the
// piece taken with E) carried to the tower and fitted with E aimed at it — the timer first, refused
// before the electromagnet, and put back on its shelf; the electromagnet dragged up the column to
// h = 2.5 m (left button), the light gate dragged plumb under it; E on the electromagnet switches it
// off: RUN. The timer reads t (E on it); E on the electromagnet again puts the ball back (RESET); h
// dragged down to 1.0 m, run again. No developer scene jump. Points: the tower's frame
// (e2e/station.ts, byHand's TOWER_HAND), the items' mounts and the stock's layout (stock.ts).

const STATION = TOWER.id;
const piece = (name: string) => TOWER.piece(`tower-${name}`);
const FROM_TOWER: Vec3 = [T.stand.x, 0, T.stand.z];
const HAND = wingHand(TOWER, T.column);

// Theory written out here, independently of the game: a release from rest at h.
const fall = (h: number, g = 9.81) => ({ t: Math.sqrt((2 * h) / g), v: -Math.sqrt(2 * g * h) });
const HIGH = fall(2.5);
const LOW = fall(1);
const panelValue = (value: number) => value.toFixed(3).replace('-', '−');
/** The tower's electromagnet at h, aimed at its carriage (its centre 0.0715 m over the ball). */
const magnet = (h: number): Vec3 => TOWER.at(0, h + 0.0715, 0.22);

/** A player before the tower, facing it. */
const SAVE = labSave(FROM_TOWER, T.column);

async function expectStation(page: Page, pattern: string) {
  await expectDebug(page, 'Station', `${STATION} ${pattern}`);
}

/**
 * Phase N8d: the pieces fitted in detail — squared to the tower before they go on: the light gate
 * either way along its beam (refused across). The timer goes on any way.
 */
const SQUARED: Record<string, boolean> = { 'light-gate': true };

async function fit(page: Page, aim: Aim, name: string) {
  const id = await take(page, aim, HAND, piece(name));
  const either = SQUARED[name];
  if (either !== undefined) {
    await squareHeld(page, id, TOWER.apparatus.rotationY * (180 / Math.PI), either);
    await aim.at(T.column);
  }
  await fitHeld(page, aim, T.column, STATION);
}

test('free fall by hand: assemble the tower, set h, plumb the gate, switch off, read t, put back, run again', async ({
  page,
}) => {
  test.setTimeout(1_200_000); // walks to the shelf beside the tower at a few fps
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectDebug(page, 'Room', TOWER.room);
  await expectStation(page, 'idle height=1.5 gravity=9.81 resolution=0.01 step 0/6');
  await expect(page.locator('.hud-objective')).toContainText('Free fall');

  // 1. The board beside the tower.
  await readBoard(page, aim, TOWER);
  await expectStation(page, 'idle .* step 1/6');

  // 2. Out of order: the timer before the electromagnet is refused with the reason, kept in the
  // hand, and put back on its shelf (E aimed at it).
  const first = await take(page, aim, HAND, piece('timer'));
  await aim.at(T.column);
  await page.keyboard.press('e');
  await expect(page.locator('.hud-toast.warn').last()).toHaveText(
    "First clamp the electromagnet on the tower's carriage rail.",
  );
  await expectDebug(page, 'Holding', first);
  await putBack(page, aim, piece('timer'), HAND); // "Put it back on shelf FF1"

  // 3. The electromagnet on the rail, the ball held up to it.
  await fit(page, aim, 'magnet');
  await fit(page, aim, 'ball');
  // The checklist's next step is still 'assemble' (step 1): it is done when the timer is fitted
  // (free-fall.json: setup step 'timer', after the magnet and the gate).
  await expectStation(page, 'idle .* step 1/6');

  // 4. The electromagnet dragged up the column to h = 2.5 m (left button held).
  await approach(page, aim, T.stand.x, T.stand.z);
  await drag(page, aim, FROM_TOWER, magnet(1.5), magnet(2.5), 'Drag the Electromagnet');
  await expectStation(page, 'idle height=2.5 gravity=9.81 resolution=0.01 step 1/6');
  await shot(page, 'free-fall-1-magnet');

  // 5. The light gate on the foot (3 cm off the path), dragged plumb; the timer by the tower.
  await fit(page, aim, 'light-gate');
  await drag(page, aim, FROM_TOWER, T.gate(0.03), T.gate(0), 'Drag the Light gate');
  await fit(page, aim, 'timer');
  // Phase N8d: its two leads — the electromagnet's into socket A (start), the gate's into B (stop):
  // E at the timer does the finishing actions in order, ahead of "Read the results".
  const timerId = pieceFor(page, piece('timer'));
  await use(page, aim, T.timer, timerId, "Plug the electromagnet's lead");
  await use(page, aim, T.timer, timerId, "Plug the light gate's lead");
  await expectStation(page, 'configured height=2.5 .* step 3/6');
  await aim.at(T.column);
  await page.waitForTimeout(400);
  await shot(page, 'free-fall-2-assembled');

  // 6. E on the electromagnet switches it off: RUN. Plumb: no notice.
  await approach(page, aim, T.stand.x, T.stand.z, 0.15);
  await use(page, aim, T.magnet(2.5), piece('magnet'), 'Switch off the electromagnet');
  await expectStation(
    page,
    `completed .* fall-time=${HIGH.t.toFixed(3)} impact-velocity=${HIGH.v.toFixed(3)} step 4/6`,
  );
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not plumb']);
  await shot(page, 'free-fall-3-landed');

  // 7. The timer: t and v against theory; no graphs without the motion sensor (Q1).
  await use(page, aim, T.timer, pieceFor(page, piece('timer')), 'Read the results');
  const panel = page.locator('.results-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('h2')).toContainText('Free fall');
  for (const [result, value, unit] of [
    ['fall-time', HIGH.t, 's'],
    ['impact-velocity', HIGH.v, 'm/s'],
  ] as const) {
    const row = panel.locator(`tr[data-result="${result}"]`);
    await expect(row.locator('.theory')).toHaveText(`${panelValue(value)} ${unit}`);
    await expect(row.locator('.measured')).toHaveText(`${panelValue(value)} ${unit}`);
  }
  await expect(panel.locator('table.results-reading[data-reading="fall-time"] td')).toHaveText([
    `${HIGH.t.toFixed(2)} s`,
    '0.01 s',
    '0.0029 s',
    '0.005 s',
  ]);
  await expect(panel.locator('svg[data-graph]')).toHaveCount(0);
  await expectStation(page, 'completed .* step 5/6');
  await shot(page, 'free-fall-4-results');

  // 8. E on the electromagnet puts the ball back (RESET); h dragged down to 1.0 m; run again.
  await aim.at(T.column); // looking away closes the results
  await expect(panel).toBeHidden();
  await use(page, aim, T.magnet(2.5), piece('magnet'), 'Put the ball back on the electromagnet');
  await expectStation(page, 'configured height=2.5 .* step 6/6');
  await drag(page, aim, FROM_TOWER, magnet(2.5), magnet(1), 'Drag the Electromagnet');
  await expectStation(page, 'configured height=1 ');
  await use(page, aim, T.magnet(1), piece('magnet'), 'Switch off the electromagnet');
  await expectStation(
    page,
    `completed height=1 .* fall-time=${LOW.t.toFixed(3)} impact-velocity=${LOW.v.toFixed(3)}`,
  );
  expect(errors).toEqual([]);
});
