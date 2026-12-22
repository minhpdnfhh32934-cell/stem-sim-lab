import { expect, test } from '@playwright/test';
import { circuitBench } from './circuitByHand';
import { pieceFor } from './byHand';
import { continueInto, sceneSave } from './saves';
import { POWER, readBoard, WING_SCENE } from './station';
import { Aim, expectDebug } from './support';

// Phase N4-A in the real app: electrical power by hand at its bench in Electricity (Phase N11: its
// own bench, its parts on shelf EP beside it). From a save of a player at the bench: the board
// read; the baseboard taken from EP2 and fitted on the mat, the supply and the leads (EP1); the
// meters (EP2) set down and zeroed with their screws; K, the ammeter, R1 = 10 Ω and R2 = 20 Ω (EP3)
// plugged in and led in series, the voltmeter across them; the ammeter's range switch turned to
// 0.01 A (F); K closed: RUN at 12 V. P, I, P1, P2 against P = U·I written out here.

const bench = circuitBench({ station: POWER, board: 'power-baseboard' });
/** Where the meters are set down to be zeroed: the bench's right end, either side of the mat. */
const AMMETER_AT = bench.at(0.82, 0.926, -0.017);
const VOLTMETER_AT = bench.at(0.82, 0.926, 0.333);
// 12 V across R1 + R2 = 30 Ω: I = 0.4 A, P = 4.8 W, P1 = I²·R1 = 1.6 W, P2 = 3.2 W.
const I = 12 / 30;
const SAVE = sceneSave(WING_SCENE, [bench.stand.x, 0, bench.stand.z], POWER.board);

test('electrical power by hand: assemble, zero, wire R1 + R2, range 0.01 A, close K, P = U·I', async ({
  page,
}) => {
  test.setTimeout(1_200_000); // a dozen trips to the shelf beside the bench at a few frames a second
  const errors = await continueInto(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectDebug(page, 'Room', POWER.room);
  await bench.expectStation(page, 'idle voltage=12 configuration=1 ammeterResolution=0.01');

  await readBoard(page, aim, POWER);
  await expect(page.locator('.hud-toast').last()).toContainText('Electrical power — instructions');

  await bench.fitBoard(page, aim);
  await bench.fit(page, aim, 'power-supply');
  await bench.plugSupply(page, aim, 'power-supply'); // its leads into the posts: the board is fed
  await bench.fit(page, aim, 'power-leads');
  // The ammeter's needle 1.5 divisions up (three clicks down), the voltmeter's 1 down (two F).
  await bench.zero(page, aim, 'power-ammeter', AMMETER_AT, 3);
  await bench.zero(page, aim, 'power-voltmeter', VOLTMETER_AT, -2);

  await bench.plug(page, aim, 'power-switch', 0, 1);
  await bench.plug(page, aim, 'power-ammeter', 1, 2, AMMETER_AT);
  await bench.plug(page, aim, 'power-resistor-10', 2, 3);
  await bench.plug(page, aim, 'power-resistor-20', 3, 4);
  await bench.plug(page, aim, 'power-voltmeter', 5, 6, VOLTMETER_AT);
  await bench.lead(page, aim, bench.plus, bench.hole(0));
  await bench.lead(page, aim, bench.hole(4), bench.minus);
  await bench.lead(page, aim, bench.hole(2), bench.hole(5));
  await bench.lead(page, aim, bench.hole(6), bench.hole(4));
  // Plugged in on its first range (0.001 A); F once: 0.01 A.
  await bench.on(page, aim, bench.between(1, 2, 0.03), 'Turn the range switch', 'g');
  await bench.expectStation(page, 'configured voltage=12 configuration=1 ammeterResolution=0.01');

  await bench.on(page, aim, bench.between(0, 1, 0.03), 'Close the switch');
  await bench.expectStation(page, 'running');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not zeroed']);
  await bench.expectStation(page, `completed .* power=${(12 * I).toFixed(3)}`, 60_000);

  // The results on the board's rim (E): every one with both meters in (Q1).
  await aim.at(bench.rim);
  await expectDebug(page, 'Focus', pieceFor(page, bench.board)); // the one its shelf handed out
  await page.keyboard.press('e');
  const panel = page.locator('.results-panel');
  await expect(panel).toBeVisible();
  const result = (id: string) => panel.locator(`tr[data-result="${id}"]`);
  // Read to the range's 0.01 A, printed with at least 3 decimals (formatResult).
  await expect(result('current').locator('.measured')).toHaveText(`${I.toFixed(3)} A`);
  await expect(result('power1').locator('.theory')).toHaveText(`${(I * I * 10).toFixed(3)} W`);
  await expect(result('power2').locator('.theory')).toHaveText(`${(I * I * 20).toFixed(3)} W`);
  expect(errors).toEqual([]);
});
