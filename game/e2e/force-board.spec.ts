import { expect, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  dragAt,
  type HandStation,
  pieceFor,
  press,
  squareHeld,
  take,
  wingHand,
  closeTablet,
  openTablet,
  tabletPanel,
} from './byHand';
import { D_TABLET, DYNAMICS, FORCES as AT_FORCES, frameOf, roomMiddle } from './station';
import {
  afterFrame,
  Aim,
  approach,
  continueFrom,
  EYE_HEIGHT,
  expectDebug,
  keyFor,
  labSave,
  menuContinue,
  use,
  type Vec3,
} from './support';

// Phase N3 in the real app: the composition of forces by hand, since N11 phase 2a (2026-12-14) at
// work on its own bench in the Dynamics room with its parts on shelf FC beside it. Continue from a
// save before the force board's board and read it; the ring and the ring clamp (FC1), the three
// spring balances (FC2), fitted (E aimed at the board); each balance
// zeroed (three turns up, F); balance 1 dragged out to 2 N, balance 2 to 3 N (2 cm a newton), the
// ring clamp turned to 60° (F twice back from 120°: E up from 90° once is 120°); the ring let go
// (RUN, E): balance 3 reads √19 N. Reload and Continue. Points: the board's frame as it stands at
// work (e2e/station.ts), its centre mark 0.33 m over the bench.
//
// Phase N8d: the pieces are fitted in detail — each taken, aimed at its socket (the board's `ring`,
// `rim`, `peg-1`, `peg-3` mounts, as ForceBoardStation.test's `socketOf`; balance 2's own socket is
// on the clamp, where the fixed spot falls back to its step) and the ring clamp squared to the board
// with the wheel (orient reversible: the right way round, else it reads the other end of the
// protractor); the ring and the balances go in any way.

const STATION = AT_FORCES.id;
const piece = (name: string) => AT_FORCES.piece(`forces-${name}`);
const BOARD = frameOf(STATION);
const BASE = AT_FORCES.apparatus.position[1];
/** A point on the board's face from its centre mark (its own x, y). */
const onBoard = (x: number, y: number): Vec3 => BOARD.at(x, BASE + 0.33 + y, 0.03);
// The board's upper left, clear of every piece.
const FORCES: HandStation = wingHand(AT_FORCES, onBoard(0.25, 0.25));
/** The stand's distance out before the board (its frame's local z). */
const OUT =
  (FORCES.stand.x - BOARD.x) * Math.sin(BOARD.yaw) +
  (FORCES.stand.z - BOARD.z) * Math.cos(BOARD.yaw);
/** The board's heading (°). */
const BOARD_YAW = BOARD.degrees;
const SAVE = labSave([AT_FORCES.boardStand.x, 0, AT_FORCES.boardStand.z], AT_FORCES.board);

async function expectStation(page: Page, pattern: string) {
  await expectDebug(page, 'Station', `${STATION} ${pattern}`);
}

test('force board by hand: ring, clamp, balances zeroed and pulled, α, let go, F3, reload', async ({
  page,
}) => {
  test.setTimeout(1_800_000);
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(page, 'idle force1=3 force2=4 angle=90 balanceResolution=0.1 step 0/7');
  await use(page, aim, AT_FORCES.board, AT_FORCES.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/7');

  // Each piece's socket (a point of the board's face at its mount); balance 2 goes on the clamp's
  // own mount (its box is not met at the fixed spot: the step's own socket takes it).
  const sockets: [string, [number, number, number]][] = [
    ['ring', onBoard(0, 0)],
    ['balance-1', onBoard(0.2, 0)],
    ['clamp', onBoard(0, 0.2)],
    ['balance-2', FORCES.fitAt],
    ['balance-3', onBoard(-0.17, -0.12)],
  ];
  for (const [name, at] of sockets) {
    const id = await take(page, aim, FORCES, piece(name));
    // The clamp goes in one way round (reversible): squared to the board. The others go in any
    // way but sit as they were held (a quarter turn off: a balance across its line, its screw and
    // hook away from this spec's points; GPU 2026-12-04), so they are squared too.
    await squareHeld(page, id, BOARD_YAW);
    await aim.at(at);
    await expect(page.locator('.hud-prompt')).toContainText('Fit the');
    await page.keyboard.press('e');
    await afterFrame(page);
    await expectDebug(page, 'Holding', '—');
  }
  // Zeroed: each balance's zero screw three turns up (aimed at its screw box along its string).
  for (const name of ['balance-1', 'balance-2', 'balance-3']) {
    // Three turns up, with the key the prompt shows for "up" (E; G turns it down: pressed before, the
    // balances ran 0.15 N further off and the run said so, GPU ni-R2-1).
    await aimAtBox(page, aim, piece(name), 'turn-up');
    await expectDebug(page, 'Focus', pieceFor(page, piece(name)));
    // "Turn the Spring balance 10 N, 0.1 N divisions up" (its full name; down on G).
    await expect(page.locator('.hud-prompt')).toContainText(
      /Turn the Spring balance .* divisions up/,
    );
    const up = await keyFor(page, 'divisions up');
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press(up);
      await afterFrame(page);
    }
  }
  // Pulled out: balance 1 to 2 N (4 cm), balance 2 to 3 N (6 cm, along its clamp's line).
  await dragAt(page, aim, FORCES, onBoard(0.19, 0), onBoard(0.17, 0), 'Drag the Balance 1');
  await dragAt(page, aim, FORCES, onBoard(0, 0.15), onBoard(0, 0.13), 'Drag the Balance 2');
  // α: the clamp turned up once (90 → 120°), then down twice (60°), aimed at its thumb screw box.
  // Step 0.6 m to the board's left (its local −x) so the view through the thumb screw at 120°
  // passes clear of balance 2 behind it (otherwise InteractionSystem.innerAlong dives from the
  // clamp into balance 2 mounted on it).
  const aside = BOARD.floor(-0.6, OUT);
  await approach(page, aim, aside.x, aside.z, 0.15);
  await aimAtBox(page, aim, piece('clamp'), 'turn-up', { hinge: 90 });
  await expectDebug(page, 'Focus', pieceFor(page, piece('clamp')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Ring clamp up');
  await page.keyboard.press('e');
  await afterFrame(page);
  // Each turn down taken where the clamp stands, at 120° then 90°.
  for (const deg of [120, 90]) {
    await aimAtBox(page, aim, piece('clamp'), 'turn-down', { hinge: deg });
    await expectDebug(page, 'Focus', pieceFor(page, piece('clamp')));
    await expect(page.locator('.hud-prompt')).toContainText('Turn the Ring clamp down');
    await page.keyboard.press('g');
    await afterFrame(page);
  }
  await expectStation(page, 'configured force1=2 force2=3 angle=60 ');

  await press(
    page,
    aim,
    onBoard(0, 0),
    pieceFor(page, piece('ring')),
    'Let go of the Light steel ring',
  );
  await expectStation(page, '(running|completed)');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not zeroed']);
  await expectStation(page, `completed .*reading3=${Math.sqrt(19).toFixed(3)}`);
  expect(errors).toEqual([]);

  // On a tablet from the dock TD: the result beside its theory, the runs kept, the guide's steps.
  const tablet = await openTablet(page, aim, FORCES, D_TABLET, roomMiddle(DYNAMICS));
  await expect(tabletPanel(page).locator('tr[data-result="reading3"] .measured')).toContainText(
    /4\.(359|4)/,
  );
  await expect(tabletPanel(page).locator('tr[data-result="reading3"] .theory')).not.toBeEmpty();
  await closeTablet(page, aim, tablet, FORCES);

  await aim.at(AT_FORCES.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured force1=2 force2=3 angle=60 ');
  expect(errors).toEqual([]);
});
