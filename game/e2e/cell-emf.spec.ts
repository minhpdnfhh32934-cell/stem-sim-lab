import { expect, test } from '@playwright/test';
import { circuitBench } from './circuitByHand';
import { pieceFor } from './byHand';
import { continueInto, sceneSave } from './saves';
import { EMF, readBoard, WING_SCENE } from './station';
import { Aim, expectDebug } from './support';

// Phase N4-A in the real app: a cell's EMF by hand at its bench in Electricity (Phase N11: its own
// bench, its parts on shelf CE beside it). From a save of a player at the bench: the board read;
// the baseboard (CE2) fitted, the leads (CE1); the meters (CE1) zeroed; the new cell (CE3: the
// source — no supply), K, the ammeter and the rheostat (CE3) plugged in and led round one loop, the
// voltmeter across the cell; the rheostat slid down to 4 Ω (F, six tenths); K closed: RUN.
// U = E − I·r and I = E/(R + r) written out with the new cell's E = 1.5 V, r = 0.3 Ω.

const bench = circuitBench({ station: EMF, board: 'emf-baseboard' });
/** Where the meters are set down to be zeroed: the bench's right end, either side of the mat. */
const AMMETER_AT = bench.at(0.82, 0.926, -0.017);
const VOLTMETER_AT = bench.at(0.82, 0.926, 0.333);
const I = 1.5 / (4 + 0.3);
const U = 1.5 - I * 0.3;
const SAVE = sceneSave(WING_SCENE, [bench.stand.x, 0, bench.stand.z], EMF.board);

test('cell EMF by hand: the cell as source, the rheostat at 4 Ω, close K, U = E − I·r', async ({
  page,
}) => {
  test.setTimeout(1_200_000); // trips to the shelf beside the bench at a few frames a second
  const errors = await continueInto(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectDebug(page, 'Room', EMF.room);
  await bench.expectStation(page, 'idle cell=0 rheostat=4');

  await readBoard(page, aim, EMF);
  await bench.fitBoard(page, aim);
  await bench.fit(page, aim, 'emf-leads');
  await bench.zero(page, aim, 'emf-ammeter', AMMETER_AT, 3);
  await bench.zero(page, aim, 'emf-voltmeter', VOLTMETER_AT, -2);

  // The cell on 5-6 (+ at 5), K on 0-1, the ammeter 1-2, the rheostat 2-3; 5 → 0, 3 → 6; the
  // voltmeter on 11-12 across the cell (5 → 11, 12 → 6).
  await bench.plug(page, aim, 'emf-cell-new', 5, 6);
  await bench.plug(page, aim, 'emf-switch', 0, 1);
  await bench.plug(page, aim, 'emf-ammeter', 1, 2, AMMETER_AT);
  await bench.plug(page, aim, 'emf-rheostat', 2, 3);
  await bench.plug(page, aim, 'emf-voltmeter', 11, 12, VOLTMETER_AT);
  await bench.lead(page, aim, bench.hole(5), bench.hole(0));
  await bench.lead(page, aim, bench.hole(3), bench.hole(6));
  await bench.lead(page, aim, bench.hole(5), bench.hole(11));
  await bench.lead(page, aim, bench.hole(12), bench.hole(6));
  await bench.expectStation(page, 'configured cell=0 rheostat=10');
  for (let i = 0; i < 6; i++) {
    await bench.on(page, aim, bench.between(2, 3, 0.03), 'Slide down', 'g');
  }
  await bench.expectStation(page, 'configured cell=0 rheostat=4');

  await bench.on(page, aim, bench.between(0, 1, 0.03), 'Close the switch');
  await bench.expectStation(page, 'running');
  await bench.expectStation(
    page,
    `completed .* voltage=${U.toFixed(3)} current=${I.toFixed(3)}`,
    60_000,
  );
  await aim.at(bench.rim);
  // The baseboard its shelf handed out.
  await expectDebug(page, 'Focus', pieceFor(page, bench.board));
  await page.keyboard.press('e');
  const panel = page.locator('.results-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('tr[data-result="voltage"] .theory')).toHaveText(`${U.toFixed(3)} V`);
  expect(errors).toEqual([]);
});
