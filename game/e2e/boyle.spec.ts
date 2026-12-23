import { expect, type Page, test } from '@playwright/test';
import {
  closeTablet,
  drag,
  fit,
  type HandStation,
  openTablet,
  pieceFor,
  tabletPanel,
  wingHand,
} from './byHand';
import { BOYLE as AT_BOYLE, M_TABLET, MATTER, roomMiddle } from './station';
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

// Phase N5-A in the real app: Boyle's law by hand, since N11 phase 2b (2026-12-15) at work on its
// own bench in Fluids, Heat & Gases with its parts on shelf BL beside it. Continue from a save
// before its board, read it; fetch the 1 mL syringe (BL3), its piston and volume stop (BL2),
// fitting each aimed at the stand; with the nozzle open, drag the piston down from 60 to 40 mL
// (V0); slide the stop to 25 mL; fetch the gauge (BL1) and fit it, pushing its tube home on the
// nozzle to trap the air. Push the piston in (E: RUN): the gauge reads p = p0·V0/V = 162 120 Pa;
// read again on a tablet from dock TM. Reload and Continue: the assembly comes back fitted.

const STATION_ID = AT_BOYLE.id;
const piece = (name: string) => AT_BOYLE.piece(`boyle-${name}`);
const onStand = (x: number, y: number, z: number): Vec3 => AT_BOYLE.onApparatus(x, y, z);
const AT_BENCH = AT_BOYLE.stand;
const FROM_BENCH: Vec3 = [AT_BENCH.x, 0, AT_BENCH.z];
// The stand's base, in front of its rod: clear of every piece.
const STATION: HandStation = wingHand(AT_BOYLE, onStand(-0.15, -0.1, 0.1));
/** m along the syringe a m³ of its volume (its mounts' `slide.per`). */
const PER = 1514;
/** The piston's rod above the barrel at V (m³): the clamp at (−0.06, 0.03), the piston's mount there. */
const piston = (v: number) => onStand(-0.06, 0.03 + v * PER + 0.03, 0);
/** The stop's collar at V (m³), on the barrel's front. */
const stop = (v: number) => onStand(-0.06, 0.03 - 0.06 + v * PER, 0.016);
const GAUGE = onStand(0.1, 0.07, 0.02);

const SAVE = labSave([AT_BOYLE.boardStand.x, 0, AT_BOYLE.boardStand.z], AT_BOYLE.board);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test("Boyle's law by hand: syringe, V0 with the nozzle open, the stop at V, the gauge on, push, read p, reload", async ({
  page,
}) => {
  test.setTimeout(1_800_000);
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(page, 'idle endVolume=0.00003 startVolume=0.00006 .* step 0/8');
  await use(page, aim, AT_BOYLE.board, AT_BOYLE.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/8');

  // 1. The syringe clamped, its piston in, the stop on the barrel.
  for (const name of ['syringe-1ml', 'piston', 'volume-stop']) {
    await fit(page, aim, STATION, piece(name));
  }
  await expectStation(page, 'idle .* step 2/8');

  // 2. The nozzle open: the piston drawn from 60 to 40 mL (left button, along the barrel).
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z, 0.15);
  await drag(page, aim, FROM_BENCH, piston(60e-6), piston(40e-6), 'Drag the Piston');
  await expectStation(
    page,
    '(?:idle|configured) endVolume=0.00003 startVolume=0.00004 .* step 3/8',
  );

  // 3. The stop slid from 30 to 25 mL.
  await drag(page, aim, FROM_BENCH, stop(30e-6), stop(25e-6), 'Drag the Volume stop');
  await expectStation(
    page,
    '(?:idle|configured) endVolume=0.000025 startVolume=0.00004 .* step 4/8',
  );

  // 4. The gauge fitted: its tube on the nozzle traps the air (V0 now fixed).
  await fit(page, aim, STATION, piece('gauge'));
  await expectStation(page, '(?:idle|configured) .* step 5/8');

  // Phase N8d: its tube pushed firmly onto the nozzle (E at the gauge: its finishing action); a
  // loose tube leaks, the run is flagged and p falls short of the law's.
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z);
  await aim.at(GAUGE);
  await expectDebug(page, 'Focus', pieceFor(page, piece('gauge')));
  await page.keyboard.press('e');
  await afterFrame(page);

  // 5. Push the piston in (E: RUN): it goes slowly to the stop.
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z);
  await aim.at(piston(40e-6));
  await expectDebug(page, 'Focus', pieceFor(page, piece('piston')));
  await expect(page.locator('.hud-prompt')).toContainText('Push the piston in');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, '(running|completed) endVolume=0.000025');
  await expectStation(page, 'completed .* step 6/8', 120_000);

  // 6. E on the gauge: p = p0·V0/V, p·V = p0·V0.
  const panel = await openResults(page, aim, GAUGE, pieceFor(page, piece('gauge')));
  await expect(panel.locator('tr[data-result="pressure"] .measured')).toContainText('162120.000');
  await expect(panel.locator('tr[data-result="volume"] .measured')).toContainText('0.000025');
  await expectStation(page, 'completed .* step 7/8');
  expect(errors).toEqual([]);

  // On a tablet from dock TM: the result beside its theory, the runs kept, the guide's steps.
  const tablet = await openTablet(page, aim, STATION, M_TABLET, roomMiddle(MATTER));
  await expect(tabletPanel(page).locator('tr[data-result="pressure"] .measured')).toContainText(
    '162120.000',
  );
  await expect(tabletPanel(page).locator('tr[data-result="pressure"] .theory')).not.toBeEmpty();
  await closeTablet(page, aim, tablet, STATION);

  // 7. Reload and Continue: the pieces come back fitted, V0 and V with them.
  await aim.at(AT_BOYLE.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, '(?:idle|configured) endVolume=0.000025 startVolume=0.00004');
  expect(errors).toEqual([]);
});
