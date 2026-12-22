import { expect, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  closeTablet,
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
import { CALORIMETER as AT_CALORIMETER, frameOf, M_TABLET, MATTER, roomMiddle } from './station';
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

// Phase N5-A in the real app: the specific heat capacity of water by hand, since N11 phase 2b
// (2026-12-15) at work on its own bench in Fluids, Heat & Gases with its parts on shelf SH beside
// it. Continue from a save before its board, read it; fetch the 300 g beaker of water (SH3), the
// immersion heater and heater supply (SH2), the thermometer and 1 J joulemeter (SH1), fitting each
// aimed at the calorimeter; zero the joulemeter (three turns up, G); turn the supply's knob to
// 60 W and switch it on (E: RUN). After its 5 minutes the thermometer reads T, ΔT, E = P·t and c;
// read again on a tablet from dock TM. Reload and Continue: the assembly comes back fitted.

const STATION_ID = AT_CALORIMETER.id;
const piece = (name: string) => AT_CALORIMETER.piece(`calorimeter-${name}`);
const CALORIMETER_YAW = frameOf(STATION_ID).degrees;
const onBench = (x: number, y: number, z: number): Vec3 => AT_CALORIMETER.onApparatus(x, y, z);
const AT_BENCH = AT_CALORIMETER.stand;
// The can's front, low: clear of every piece.
const STATION: HandStation = wingHand(AT_CALORIMETER, onBench(-0.08, -0.06, 0.08));
const JOULEMETER = onBench(0.15, -0.06, -0.065);
const SUPPLY = onBench(0.325, -0.075, -0.065);
const THERMOMETER = onBench(-0.05, 0.2, -0.02); // its stem above the lid

const SAVE = labSave(
  [AT_CALORIMETER.boardStand.x, 0, AT_CALORIMETER.boardStand.z],
  AT_CALORIMETER.board,
);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

/** E on a fitted piece `times`, aimed at it: its finishing actions, in order (a lead, the lid). */
async function finishAt(page: Page, aim: Aim, at: Vec3, name: string, times = 1) {
  await aim.at(at);
  await expectDebug(page, 'Focus', pieceFor(page, piece(name)));
  for (let i = 0; i < times; i++) {
    await page.keyboard.press('e');
    await afterFrame(page);
  }
}

test('specific heat by hand: assemble, zero the joulemeter, 60 W, switch on, read c, reload', async ({
  page,
}) => {
  test.setTimeout(1_800_000);
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(page, 'idle power=40 waterMass=0.2 .* step 0/7');
  await use(page, aim, AT_CALORIMETER.board, AT_CALORIMETER.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/7');

  // 1. The pieces, each fitted aimed at the calorimeter: the beaker sets m from its label. Phase
  // N8d: the joulemeter is squared to the calorimeter first (the wheel, held up clear of it): turned
  // half a turn it would go in the wrong way round and count the energy negative.
  for (const name of ['water-300', 'heater', 'thermometer', 'joulemeter-1j', 'supply']) {
    if (name !== 'joulemeter-1j' && name !== 'supply') {
      await fit(page, aim, STATION, piece(name));
      continue;
    }
    const id = await take(page, aim, STATION, piece(name));
    const [fx, fy, fz] = STATION.fitAt;
    await aim.at([fx, fy + 0.7, fz]);
    await squareHeld(page, id, CALORIMETER_YAW);
    await aim.at(STATION.fitAt);
    await expectDebug(page, 'Focus', STATION_ID);
    await seatHeld(page, aim);
  }
  await expectStation(page, 'configured power=40 waterMass=0.3 .* step 2/7');

  // Its finishing actions, E at each piece: the lid pressed down, the heater's leads into the
  // joulemeter's output, the supply into its input (undone, the run is flagged and goes wrong).
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z);
  await finishAt(page, aim, THERMOMETER, 'thermometer');
  await finishAt(page, aim, JOULEMETER, 'joulemeter-1j');
  await finishAt(page, aim, SUPPLY, 'supply');

  // 2. The joulemeter zeroed from the bench's front: three half-turns up (G; E reads its results).
  await aimAtBox(page, aim, piece('joulemeter-1j'), 'turn-up');
  await expectDebug(page, 'Focus', pieceFor(page, piece('joulemeter-1j')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Joulemeter');
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('g');
    await afterFrame(page);
  }

  await expectStation(page, 'configured .* step 3/7');

  // 3. The supply's knob up to 60 W (E), then its rocker switched on (E).
  await aimAtBox(page, aim, piece('supply'), 'turn-up');
  await expectDebug(page, 'Focus', pieceFor(page, piece('supply')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Heater supply up');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, 'configured power=60 waterMass=0.3 .* step 4/7');
  await aimAtBox(page, aim, piece('supply'), 'switch-on');
  await expectDebug(page, 'Focus', pieceFor(page, piece('supply')));
  await expect(page.locator('.hud-prompt')).toContainText('Switch on the Heater supply');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, '(running|completed) power=60');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not zeroed']);
  await expectStation(page, 'completed .* step 5/7', 120_000);

  // 4. E on the thermometer: E = P·t = 18 000 J, and c a little above 4181 J/(kg·K).
  const panel = await openResults(page, aim, THERMOMETER, pieceFor(page, piece('thermometer')));
  await expect(panel.locator('tr[data-result="energy"] .measured')).toContainText('18000.000');
  const c = parseFloat(
    (await panel.locator('tr[data-result="specificHeatSeen"] .measured').textContent()) ?? '',
  );
  expect(c).toBeGreaterThan(4181);
  expect(c).toBeLessThan(4400);
  await expectStation(page, 'completed .* step 6/7');
  expect(errors).toEqual([]);

  // On a tablet from dock TM: the result beside its theory, the runs kept, the guide's steps.
  const tablet = await openTablet(page, aim, STATION, M_TABLET, roomMiddle(MATTER));
  await expect(tabletPanel(page).locator('tr[data-result="energy"] .measured')).toContainText(
    '18000.000',
  );
  await expect(
    tabletPanel(page).locator('tr[data-result="specificHeatSeen"] .theory'),
  ).not.toBeEmpty();
  await closeTablet(page, aim, tablet, STATION);

  // 5. Reload and Continue: the pieces come back fitted, the supply off, no run.
  await aim.at(AT_CALORIMETER.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured power=60 waterMass=0.3');
  expect(errors).toEqual([]);
});
