import { expect, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  closeTablet,
  dragAlong,
  fit,
  type HandStation,
  openTablet,
  pieceFor,
  seatHeld,
  squareHeld,
  tabletPanel,
  take,
  wingHand,
} from './byHand';
import { CHARLES as AT_CHARLES, frameOf, M_TABLET, MATTER, roomMiddle } from './station';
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

// Phase N5-A in the real app: Charles's law by hand, since N11 phase 2b (2026-12-15) at work on its
// own bench in Fluids, Heat & Gases with its parts on shelf CH beside it. Continue from a save
// before its board, read it; fetch the 12 cm air-column tube (CH3), the ruler and thermometer
// (CH1) and the bath thermostat (CH2), fitting each aimed at the bath; plug in the hot plate and
// lower the thermostat's probe; slide the ruler 6 mm down onto the tube's foot; turn the
// thermostat to 80 °C and switch it on (E: RUN). The ruler reads L = L0·(t + 273.15)/(t0 + 273.15);
// read again on a tablet from dock TM. Reload and Continue: the assembly comes back fitted.

const STATION_ID = AT_CHARLES.id;
const piece = (name: string) => AT_CHARLES.piece(`charles-${name}`);
const BATH_YAW = frameOf(STATION_ID).degrees;
const onBath = (x: number, y: number, z: number): Vec3 => AT_CHARLES.onApparatus(x, y, z);
const AT_BENCH = AT_CHARLES.stand;
// The hot plate's front: clear of every piece.
const STATION: HandStation = wingHand(AT_CHARLES, onBath(-0.08, -0.105, 0.09));
/** The ruler's left edge on its mount, `slide` m up from its zero. */
const ruler = (slide: number) => onBath(-0.043, 0.055 + slide, -0.006);
const THERMOSTAT = onBath(0.22, -0.08, 0.06);

const SAVE = labSave([AT_CHARLES.boardStand.x, 0, AT_CHARLES.boardStand.z], AT_CHARLES.board);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test("Charles's law by hand: tube, ruler zeroed, thermometer, thermostat at 80 °C, switch on, read L, reload", async ({
  page,
}) => {
  test.setTimeout(1_800_000);
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(page, 'idle bathTemperature=60 startLength=0.1 .* step 0/7');
  await use(page, aim, AT_CHARLES.board, AT_CHARLES.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/7');

  // 1. The pieces, each fitted aimed at the bath: the tube sets L0 from its label.
  // The thermostat is squared to the bath so its knob and power switch face front.
  for (const name of ['tube-12', 'ruler', 'thermometer', 'thermostat']) {
    if (name === 'thermostat') {
      const id = await take(page, aim, STATION, piece(name));
      await squareHeld(page, id, BATH_YAW);
      await aim.at(STATION.fitAt);
      await seatHeld(page, aim);
    } else {
      await fit(page, aim, STATION, piece(name));
    }
  }
  await expectStation(page, 'configured bathTemperature=60 startLength=0.12 .* step 2/7');

  // Phase N8d: the thermostat's finishing actions, E at it in order: the hot plate plugged in, then
  // its probe lowered into the water (undone, the run is flagged and goes wrong).
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z, 0.15);
  await aim.at(THERMOSTAT);
  await expectDebug(page, 'Focus', pieceFor(page, piece('thermostat')));
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('e');
    await afterFrame(page);
  }

  // 2. The ruler slid 6 mm down: its 0 at the tube's sealed foot.
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z, 0.15);
  await dragAlong(page, aim, ruler(0.006), [0, 1, 0], -0.006, 'Drag the Ruler');
  await expectStation(page, 'configured .* step 3/7');

  // 3. The thermostat knob turned up to 80 °C (E on knob), then its rocker switched on (E: RUN).
  await aimAtBox(page, aim, piece('thermostat'), 'turn-up');
  await expectDebug(page, 'Focus', pieceFor(page, piece('thermostat')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Bath thermostat up');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, 'configured bathTemperature=80 .* step 4/7');
  await aimAtBox(page, aim, piece('thermostat'), 'switch-on');
  await expectDebug(page, 'Focus', pieceFor(page, piece('thermostat')));
  await expect(page.locator('.hud-prompt')).toContainText('Switch on the Bath thermostat');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, '(running|completed) bathTemperature=80');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(["not at the column's foot"]);
  await expectStation(page, 'completed .* step 5/7', 120_000);

  // 4. E on the ruler: t and L, L ∝ the absolute temperature.
  const panel = await openResults(page, aim, ruler(0), pieceFor(page, piece('ruler')));
  await expect(panel.locator('tr[data-result="temperature"] .measured')).toContainText('80.000');
  await expect(panel.locator('tr[data-result="length"] .measured')).toContainText(
    ((0.12 * 353.15) / 293.15).toFixed(3),
  );
  await expectStation(page, 'completed .* step 6/7');
  expect(errors).toEqual([]);

  // On a tablet from dock TM: the result beside its theory, the runs kept, the guide's steps.
  const tablet = await openTablet(page, aim, STATION, M_TABLET, roomMiddle(MATTER));
  await expect(tabletPanel(page).locator('tr[data-result="length"] .measured')).toContainText(
    ((0.12 * 353.15) / 293.15).toFixed(3),
  );
  await expect(tabletPanel(page).locator('tr[data-result="length"] .theory')).not.toBeEmpty();
  await closeTablet(page, aim, tablet, STATION);

  // 5. Reload and Continue: the pieces come back fitted, L0 and t with them.
  await aim.at(AT_CHARLES.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured bathTemperature=80 startLength=0.12');
  expect(errors).toEqual([]);
});
