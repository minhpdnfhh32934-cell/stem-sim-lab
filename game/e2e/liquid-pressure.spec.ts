import { expect, type Page, test } from '@playwright/test';
import {
  closeTablet,
  drag,
  dragAlong,
  type HandStation,
  openTablet,
  pieceFor,
  press,
  squareHeld,
  tabletPanel,
  take,
  wingHand,
} from './byHand';
import { frameOf, M_TABLET, MATTER, PRESSURE as AT_PRESSURE, roomMiddle } from './station';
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

// Phase N5-A in the real app: pressure in a liquid by hand, since N11 phase 2b (2026-12-15) at
// work on its own bench in Fluids, Heat & Gases with its parts on shelf LP beside it. Continue
// from a save before its board, read it; fetch a bottle of salt water (LP3), the probe (LP2) and
// the U-tube manometer (LP1), fitting each aimed at the tank; pour the bottle to the tank's mark
// and push the manometer's tube home on the probe's rod; slide the manometer's scale 1 cm down
// onto its zero and the probe's depth stop to 15 cm; lower the probe (E: RUN). The manometer reads
// Δh = (ρ/ρ_w)·h and ρ·g·h for ρ = 1197.2 kg/m³; read again on a tablet from dock TM. Reload and
// Continue: the assembly comes back fitted.

const STATION_ID = AT_PRESSURE.id;
const piece = (name: string) => AT_PRESSURE.piece(`pressure-${name}`);
const TANK_YAW = frameOf(STATION_ID).degrees;
const onTank = (x: number, y: number, z: number): Vec3 => AT_PRESSURE.onApparatus(x, y, z);
const AT_BENCH = AT_PRESSURE.stand;
const FROM_BENCH: Vec3 = [AT_BENCH.x, 0, AT_BENCH.z];
// The base between the tank and the manometer.
const STATION: HandStation = wingHand(AT_PRESSURE, onTank(0.05, -0.2, 0.12));
/** The probe's rod above its funnel with the stop at h (its mount at the surface, 0.04 up). */
const probe = (h: number) => onTank(-0.17, 0.04 - h + 0.12, 0);
/** The manometer's board, `slide` m up from its zero. */
const manometer = (slide: number) => onTank(0.24, -0.03 + slide + 0.1, -0.04);
/** The bottle standing at the tank's mount. */
const BOTTLE = onTank(-0.34, -0.18, 0.09);
/** The finishing actions' prompts (their labels in the experiment's data). */
const FINISH = {
  'bottle-salt-water': "Pour in until the surface is level with the tank's mark",
  manometer: "Push the manometer's tube home on the probe's rod",
} as const;

const SAVE = labSave([AT_PRESSURE.boardStand.x, 0, AT_PRESSURE.boardStand.z], AT_PRESSURE.board);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test('liquid pressure by hand: salt water, probe stopped at 15 cm, manometer zeroed, lower, read Δh, reload', async ({
  page,
}) => {
  test.setTimeout(1_800_000);
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(page, 'idle liquid=0 depth=0.2 .* step 0/7');
  await use(page, aim, AT_PRESSURE.board, AT_PRESSURE.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/7');

  // 1. The tank filled from the salt water bottle, the probe clamped, the manometer beside it.
  // Phase N8d: the bottle is poured and the manometer's tube pushed home (E at each, once fitted).
  for (const name of ['bottle-salt-water', 'probe', 'manometer'] as const) {
    // Each goes in any way but sits as it was held: squared to the tank first, so its points here
    // are where it sits.
    const id = await take(page, aim, STATION, piece(name));
    await squareHeld(page, id, TANK_YAW);
    await aim.at(STATION.fitAt);
    await page.keyboard.press('e');
    await afterFrame(page);
    await expectDebug(page, 'Holding', '—');
    if (name === 'probe') continue;
    await press(
      page,
      aim,
      name === 'manometer' ? manometer(0.01) : BOTTLE,
      pieceFor(page, piece(name)),
      FINISH[name],
    );
  }
  await expectStation(page, 'idle liquid=1 depth=0.2 .* step 2/7');

  // 2. The manometer's scale slid 1 cm down onto its zero, the probe's stop up to 15 cm.
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z, 0.15);
  await dragAlong(page, aim, manometer(0.01), [0, 1, 0], -0.01, 'Drag the U-tube manometer');
  await expectStation(page, '(?:idle|configured) .* step 3/7');
  await drag(page, aim, FROM_BENCH, probe(0.2), probe(0.15), 'Drag the Pressure probe');
  await expectStation(page, '(?:idle|configured) liquid=1 depth=0.15 .* step 4/7');

  // 3. Lower the probe (E: RUN), no notice; it stops 15 cm down.
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z);
  await aim.at(probe(0.15));
  await expectDebug(page, 'Focus', pieceFor(page, piece('probe')));
  await expect(page.locator('.hud-prompt')).toContainText('Lower the probe');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, '(running|completed) liquid=1 depth=0.15');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not zeroed']);
  await expectStation(page, 'completed .* step 5/7', 120_000);

  // 4. E on the manometer: Δh = (1197.2/998.2)·0.15 m, ρ·g·h = 1197.2 × 9.81 × 0.15 Pa.
  const panel = await openResults(page, aim, manometer(0), pieceFor(page, piece('manometer')));
  await expect(panel.locator('tr[data-result="manometerDifference"] .measured')).toContainText(
    ((1197.2 / 998.2) * 0.15).toFixed(3),
  );
  await expect(panel.locator('tr[data-result="gaugePressure"] .measured')).toContainText(
    (1197.2 * 9.81 * 0.15).toFixed(3),
  );
  await expectStation(page, 'completed .* step 6/7');
  expect(errors).toEqual([]);

  // On a tablet from dock TM: the result beside its theory, the runs kept, the guide's steps.
  const tablet = await openTablet(page, aim, STATION, M_TABLET, roomMiddle(MATTER));
  await expect(
    tabletPanel(page).locator('tr[data-result="gaugePressure"] .measured'),
  ).toContainText((1197.2 * 9.81 * 0.15).toFixed(3));
  await expect(
    tabletPanel(page).locator('tr[data-result="gaugePressure"] .theory'),
  ).not.toBeEmpty();
  await closeTablet(page, aim, tablet, STATION);

  // 5. Reload and Continue: the pieces come back fitted, the liquid and h with them.
  await aim.at(AT_PRESSURE.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, '(?:idle|configured) liquid=1 depth=0.15');
  expect(errors).toEqual([]);
});
