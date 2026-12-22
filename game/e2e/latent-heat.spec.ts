import { expect, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  closeTablet,
  fit,
  type HandStation,
  openTablet,
  pieceFor,
  squareHeld,
  tabletPanel,
  take,
  wingHand,
} from './byHand';
import { frameOf, ICE as AT_ICE, M_TABLET, MATTER, roomMiddle } from './station';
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

// Phase N5-A in the real app: the latent heat of fusion of ice by hand, since N11 phase 2b
// (2026-12-15) at work on its own bench in Fluids, Heat & Gases with its parts on shelf LH beside
// it. Continue from a save before its board, read it; fetch the immersion heater and heater supply
// (LH2), two electronic balances (LH3), the 1 J joulemeter and digital timer (LH1), fitting each
// aimed at the funnels; zero the joulemeter (G three times), turn the supply to 48 W and the timer
// to 6 min, switch the supply on (E: RUN). When the timer switches it off, the heated funnel's
// balance reads m₁, m₂, E and λ = E/(m₁ − m₂) = 3.336 × 10⁵ J/kg; read again on a tablet from dock
// TM. Reload and Continue: the assembly comes back fitted.

const STATION_ID = AT_ICE.id;
const piece = (name: string) => AT_ICE.piece(`ice-${name}`);
const FUNNELS_YAW = frameOf(STATION_ID).degrees;
const onFunnels = (x: number, y: number, z: number): Vec3 => AT_ICE.onApparatus(x, y, z);
const AT_BENCH = AT_ICE.stand;
// The stand's rod, between the funnels.
const STATION: HandStation = wingHand(AT_ICE, onFunnels(0, 0.1, -0.09));
const JOULEMETER = onFunnels(0, -0.135, 0.1);
const SUPPLY = onFunnels(0.31, -0.13, 0.05);
const HEATED_BALANCE = onFunnels(-0.13, -0.165, 0.05);
const HEATER = onFunnels(-0.13, 0.13, 0);

const SAVE = labSave([AT_ICE.boardStand.x, 0, AT_ICE.boardStand.z], AT_ICE.board);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

/** E on a fitted piece `times`, aimed at it: its finishing actions, in order (a lead, the heater). */
async function finishAt(page: Page, aim: Aim, at: Vec3, name: string, times = 1) {
  await aim.at(at);
  await expectDebug(page, 'Focus', pieceFor(page, piece(name)));
  for (let i = 0; i < times; i++) {
    await page.keyboard.press('e');
    await afterFrame(page);
  }
}

test('latent heat by hand: assemble from shelf LH, zero, 48 W for 6 min, switch on, read λ, reload', async ({
  page,
}) => {
  test.setTimeout(1_800_000);
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(page, 'idle power=36 heatingTime=240 .* step 0/8');
  await use(page, aim, AT_ICE.board, AT_ICE.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/8');

  // 1. The pieces, each fitted aimed at the funnels.
  // Phase N8d: the joulemeter is squared to the funnels first (the wheel, held up clear of them):
  // turned half a turn it would go in the wrong way round and count the energy negative.
  for (const name of [
    'heater',
    'balance-heated',
    'balance-control',
    'joulemeter-1j',
    'supply',
    'timer',
  ]) {
    if (name !== 'joulemeter-1j' && name !== 'supply') {
      await fit(page, aim, STATION, piece(name));
      continue;
    }
    const id = await take(page, aim, STATION, piece(name));
    const [fx, fy, fz] = STATION.fitAt;
    await aim.at([fx, fy + 0.7, fz]);
    await squareHeld(page, id, FUNNELS_YAW);
    await aim.at(STATION.fitAt);
    await expectDebug(page, 'Focus', STATION_ID);
    await page.keyboard.press('e');
    await afterFrame(page);
    await expectDebug(page, 'Holding', '—');
  }
  await expectStation(page, 'configured .* step 2/8');

  // Its finishing actions, E at each piece: the heater buried in the ice, its leads into the
  // joulemeter's output, the supply into its input (undone, the run is flagged and goes wrong).
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z);
  await finishAt(page, aim, HEATER, 'heater');
  await finishAt(page, aim, JOULEMETER, 'joulemeter-1j');
  await finishAt(page, aim, SUPPLY, 'supply');

  // 2. The joulemeter zeroed (G: its zero knob three half-turns up), the supply to 48 W (E on its
  //    power knob), the timer to 6 min (G on its range switch).
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z);
  await aimAtBox(page, aim, piece('joulemeter-1j'), 'turn-up');
  await expectDebug(page, 'Focus', pieceFor(page, piece('joulemeter-1j')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Joulemeter');
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('g');
    await afterFrame(page);
  }
  await expectStation(page, 'configured .* step 3/8');
  await aimAtBox(page, aim, piece('supply'), 'turn-up');
  await expectDebug(page, 'Focus', pieceFor(page, piece('supply')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Heater supply up');
  await page.keyboard.press('e');
  await afterFrame(page);
  await aimAtBox(page, aim, piece('timer'), 'turn-up');
  await expectDebug(page, 'Focus', pieceFor(page, piece('timer')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Digital timer up');
  await page.keyboard.press('g');
  await afterFrame(page);
  await expectStation(page, 'configured power=48 heatingTime=360 .* step 5/8');

  // 3. The supply switched on (E on its power rocker: RUN); the timer switches it off after 6 min.
  await aimAtBox(page, aim, piece('supply'), 'switch-on');
  await expectDebug(page, 'Focus', pieceFor(page, piece('supply')));
  await expect(page.locator('.hud-prompt')).toContainText('Switch on the Heater supply');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, '(running|completed) power=48');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not zeroed']);
  await expectStation(page, 'completed .* step 6/8', 120_000);

  // 4. E on the heated funnel's balance: E = P·t = 17 280 J, λ = E/(m₁ − m₂) exactly the model's.
  const panel = await openResults(
    page,
    aim,
    HEATED_BALANCE,
    pieceFor(page, piece('balance-heated')),
  );
  await expect(panel.locator('tr[data-result="energy"] .measured')).toContainText('17280.000');
  await expect(panel.locator('tr[data-result="latentHeatSeen"] .measured')).toContainText(
    '333600.000',
  );
  await expectStation(page, 'completed .* step 7/8');
  expect(errors).toEqual([]);

  // On a tablet from dock TM: the result beside its theory, the runs kept, the guide's steps.
  const tablet = await openTablet(page, aim, STATION, M_TABLET, roomMiddle(MATTER));
  await expect(tabletPanel(page).locator('tr[data-result="energy"] .measured')).toContainText(
    '17280.000',
  );
  await expect(
    tabletPanel(page).locator('tr[data-result="latentHeatSeen"] .theory'),
  ).not.toBeEmpty();
  await closeTablet(page, aim, tablet, STATION);

  // 5. Reload and Continue: the pieces come back fitted, P and t with them.
  await aim.at(AT_ICE.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured power=48 heatingTime=360');
  expect(errors).toEqual([]);
});
