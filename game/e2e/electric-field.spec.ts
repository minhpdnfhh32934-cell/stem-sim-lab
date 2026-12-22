import { expect, type Page, test } from '@playwright/test';
import { aimAtBox, drag, type EntityStates, outOfStock } from './byHand';
import { FIELD, readBoard } from './station';
import {
  afterFrame,
  Aim,
  approach,
  continueFrom,
  EYE_HEIGHT,
  expectDebug,
  labSave,
  menuContinue,
  openResults,
  use,
  type Vec3,
} from './support';

// Phase N5-C in the real app: the electric field by hand at the field display in the dark booth —
// a simulation (its desk, dials, buttons, display and monitor gone; the charges on the tablet's
// Simulation tab, D6). Since Phase N11 the booth is Electricity's field darkroom, its display at
// work on its own bench and its probe on shelf EF beside it. This spec continues from a save of the
// field probe clipped on the display's rail at r = 10 cm, its zero screw 2 turns off (the states
// ElectricFieldStation.test's Continue keeps), and works it by hand: the board read, the probe
// zeroed (two clicks down: D5's adjustment), slid to 20 cm (left button), the display's SCAN key
// (E: RUN), the probe read (E). Reload and Continue: the probe comes back at 20 cm. Points: the
// display's frame as it stands at work (e2e/station.ts).

const STATION_ID = FIELD.id;
const PROBE_ID = FIELD.piece('field-probe');
const on = (x: number, y: number, z: number) => FIELD.onApparatus(x, y, z);
/** Before the display, 1 m out from the bench's centre line. */
const AT_BENCH = FIELD.floor(0, 1);
const FROM: Vec3 = [AT_BENCH.x, 0, AT_BENCH.z];
/** The probe on its rail at r (its mount at Q1, sliding along the display's +x). */
const PROBE = (r: number) => on(-0.025 + r, -0.15, 0.23);
/** The display's case, clear of the probe: its SCAN key. */
const CASE = on(0.4, -0.12, -0.08);

const STATES: EntityStates = {
  [STATION_ID]: {
    'param.charge': 5e-9,
    'param.secondCharge': 0,
    'param.probeDistance': 0.1,
    'setup.probe': true,
    'setup.distance': true,
  },
  [PROBE_ID]: { mount: `${STATION_ID}/probe`, slide: 0.1, turn: 2, 'stock.out': true },
};
const SAVE = labSave([AT_BENCH.x, 0, AT_BENCH.z], FIELD.board, STATES);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test('the electric field by hand: zero the probe, slide it to 20 cm, scan, read E, reload', async ({
  page,
}) => {
  test.setTimeout(600_000);
  const errors = await continueFrom(page, SAVE);
  outOfStock(page, [PROBE_ID]);
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(page, 'configured charge=5e-9 secondCharge=0 probeDistance=0.1');
  await expectDebug(page, 'Room', FIELD.room);
  await readBoard(page, aim, FIELD);
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z, 0.15);

  // 1. The probe zeroed: its screw clicked down twice (left button).
  await aimAtBox(page, aim, PROBE_ID, 'turn-down', { slide: 0.1 });
  await expectDebug(page, 'Focus', PROBE_ID);
  for (let i = 0; i < 2; i++) {
    await page.mouse.down();
    await page.mouse.up();
    await afterFrame(page);
  }

  // 2. The probe dragged along the rail from 10 to 20 cm.
  await drag(page, aim, FROM, PROBE(0.1), PROBE(0.2), 'Drag the Field probe');
  await expectStation(page, 'configured .* probeDistance=0.2');

  // 3. The display's SCAN key (E): the probe's point moves out from 3 to 25 cm in 6 s.
  await use(page, aim, CASE, STATION_ID, 'Press the display’s SCAN key');
  await expectStation(page, '(running|completed) .* probeDistance=0.2');
  await expectStation(page, 'completed', 60_000);
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not zeroed']);

  // 4. E on the probe: E1 = k·Q1/r² = 8.988e9 × 5e-9 / 0.04 ≈ 1124 V/m.
  const panel = await openResults(page, aim, PROBE(0.2), PROBE_ID);
  const e1 = parseFloat(
    (await panel.locator('tr[data-result="fieldOne"] .measured').textContent()) ?? '',
  );
  expect(Math.abs(e1 - (8.9875517923e9 * 5e-9) / 0.04) / e1).toBeLessThan(0.01);
  expect(errors).toEqual([]);

  // 5. Reload and Continue: the probe back on the rail at 20 cm.
  await aim.at(FIELD.at(0, EYE_HEIGHT, 0)); // towards the display
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured .* probeDistance=0.2');
  expect(errors).toEqual([]);
});
