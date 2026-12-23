import { expect, type Page, test } from '@playwright/test';
import { aimAtBox, type HandStation, pieceFor, press, squareHeld, take, wingHand } from './byHand';
import { BALANCE as MG } from './station';
import {
  afterFrame,
  Aim,
  continueFrom,
  expectDebug,
  labSave,
  menuContinue,
  openResults,
  use,
  type Vec3,
} from './support';

// Phase N4 in the real app: the force on a current in a magnetic field by hand, since N11 phase 2b
// (2026-12-15) at work on its own bench in the Magnetism & Nuclear room (its east wall) with its
// parts on shelf MG beside it. Continue from a save before its board (no developer jump), read it;
// fetch the 0.001 g electronic balance and the ammeter (MG1), the U-magnet and the 8 cm wire loop
// (MG2), the protractor turntable and the current-controlled supply (MG3), each fitted aimed at the
// stand (its step decides where); tare the balance with the magnet on (three left clicks on its
// knob); turn the supply's knob to 3 A (F) and switch it on (E: RUN). After its 2 s the balance
// reads Δm and F = B·I·L·sin α, written out here with the definition's B = 0.06 T. Reload and
// Continue: the assembly comes back fitted. Written blind (no Playwright on the shared machine):
// points are the stand's frame as it stands at work (e2e/station.ts), its item's mounts
// (current-balance, turned with its bench: its +z faces the player). NOT RUN on its new bench.

const STATION_ID = MG.id;
const piece = (name: string) => MG.piece(`balance-${name}`);
const STATION: HandStation = wingHand(MG, MG.onApparatus(-0.22, 0, 0)); // the base's free left end
/** The stand's heading (°): each piece is squared to it. */
const YAW = MG.frame.degrees;
const BOARD: Vec3 = MG.board;
/** The balance's front face (as fitted on its mount). */
const BALANCE = MG.onApparatus(-0.06, -0.1075, 0.065);
/** The wire loop's upper half, hung from the arm's hook (0.12 m tall, its centre at the hook). */
const LOOP = MG.onApparatus(-0.06, 0.06, 0.004);
/** Written out here: B = 0.06 T (the definition's), I = 3 A, L = 8 cm, α = 90°, g = 9.81 m/s². */
const F = 0.06 * 3 * 0.08;
const DM = F / 9.81;

const SAVE = labSave([MG.boardStand.x, 0, MG.boardStand.z], BOARD);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test('magnetic force by hand: assemble, tare, 3 A, switch on, read Δm and F, reload', async ({
  page,
}) => {
  test.setTimeout(1_800_000); // six walks to the shelf beside the bench at SwiftShader's rate
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  // The save's view exactly, not the panel's whole degrees (sync): half a degree is 9 mm a metre
  // away, as much as the small parts aimed at here are wide.
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  await expectStation(
    page,
    'idle current=2 wireLength=0.04 angle=90 balanceResolution=0.00001 step 0/7',
  );
  await use(page, aim, BOARD, MG.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/7');

  // 1. The pieces, each fitted aimed at the stand: the fine balance sets d, the 8 cm loop L.
  // Phase N8d: each squared to the stand first (turned with its bench): the magnet goes in one
  // way round (reversible: the other way reverses the field) on the turntable on the balance
  // (symmetric), so those two are squared the right way round too; the others go in any way but
  // sit as they were held, so the points here are met only squared.
  for (const name of ['electronic-fine', 'turntable', 'magnet', 'loop-8', 'supply', 'ammeter']) {
    const id = await take(page, aim, STATION, piece(name));
    await squareHeld(page, id, YAW);
    await aim.at(STATION.fitAt);
    await page.keyboard.press('e');
    await afterFrame(page);
    await expectDebug(page, 'Holding', '—');
  }
  // Phase N8d: the supply's leads plugged into the loop's terminals (its finishing action, E):
  // unplugged, no current flows.
  await press(page, aim, LOOP, pieceFor(page, piece('loop-8')), "Plug the supply's leads");
  await expectStation(
    page,
    'configured current=2 wireLength=0.08 angle=90 balanceResolution=0.000001 step 2/7',
  );

  // 2. The balance tared with the magnet on: its zero screw three clicks down.
  await aimAtBox(page, aim, piece('electronic-fine'), 'turn-down');
  await expectDebug(page, 'Focus', pieceFor(page, piece('electronic-fine')));
  for (let i = 0; i < 3; i++) {
    await page.mouse.down();
    await page.mouse.up();
    await afterFrame(page);
  }
  await expectStation(page, 'configured .* step 3/7');

  // 3. The supply's knob up to 3 A (E on its knob), then its rocker switched on (E): RUN.
  await aimAtBox(page, aim, piece('supply'), 'turn-up');
  await expectDebug(page, 'Focus', pieceFor(page, piece('supply')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, 'configured current=3 .* step 4/7');
  await aimAtBox(page, aim, piece('supply'), 'switch-on');
  await expectDebug(page, 'Focus', pieceFor(page, piece('supply')));
  await expect(page.locator('.hud-prompt')).toContainText('Switch on the');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, '(running|completed) current=3');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not tared']);
  await expectStation(page, `completed .* force=${F.toFixed(3)} current=3.000 step 5/7`, 60_000);

  // 4. E on the balance: Δm to its 0.001 g, F = Δm·g; the ammeter's 3 A.
  const panel = await openResults(page, aim, BALANCE, pieceFor(page, piece('electronic-fine')));
  await expect(panel.locator('tr[data-result="balanceReading"] .measured')).toContainText(
    `${DM.toFixed(4)} kg`, // the run's value at two significant figures (formatResult: 0.0015 kg)
  );
  await expect(panel.locator('tr[data-result="current"] .measured')).toContainText('3.000 A'); // formatResult: at least 3 decimals
  await expectStation(page, 'completed .* step 6/7');
  expect(errors).toEqual([]);

  // 5. Reload and Continue: the pieces come back fitted, the supply off, no run.
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured current=3 wireLength=0.08 angle=90');
  expect(errors).toEqual([]);
});
