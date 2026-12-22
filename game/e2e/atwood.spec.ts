import { expect, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  dragAt,
  fit,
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
import { ATWOOD as AT_ATWOOD, D_TABLET, DYNAMICS, frameOf, roomMiddle } from './station';
import {
  afterFrame,
  Aim,
  continueFrom,
  EYE_HEIGHT,
  expectDebug,
  labSave,
  menuContinue,
  use,
} from './support';

// Phase N3 in the real app: the Atwood machine by hand, since N11 phase 2a (2026-12-14) at work on
// its own bench in the Dynamics room with its parts on shelf AT beside it. Continue from a save
// before its board and read it; then each piece from its shelf (AT2, AT3, AT1: the piece taken with
// E) carried to the stand and fitted (E aimed at the stand: its step decides where) — the pulley,
// the string, the 150 g pair, a 10 g rider, the landing pad with its gate, the timer; the pair
// balanced with its trim screw (three turns up), the pad dragged down the pole to h = 0.8 m; the
// masses let go (RUN, E). The timer reads t, a and g. Reload and Continue: the assembly comes back.
// Phase N8d: the pair is squared to the stand with the wheel before it is fitted (the one with the
// card and peg facing the student), and the timer's two leads are plugged (E at it twice: the
// contact lead, then the light gate's). Points: the stand's frame as it stands at work
// (e2e/station.ts), its local +z towards the player.

const STATION = AT_ATWOOD.id;
const piece = (name: string) => AT_ATWOOD.piece(`atwood-${name}`);
const FRAME = frameOf(STATION);
const BASE = AT_ATWOOD.apparatus.position[1];
/** The stand's heading (°); the pair is squared to it. */
const STAND_YAW = FRAME.degrees;
/** A point of the stand from its base centre (its own x, y up, z). */
const onStand = (x: number, y: number, z: number) => FRAME.at(x, BASE + y, z);
// The base's back right, clear of every piece.
const ATWOOD: HandStation = wingHand(AT_ATWOOD, onStand(0.15, 0.02, -0.1));
/** The right mass at its start (the pair's box, where the string's hook holds it). */
const MASSES = onStand(0, 0.95, 0);
const TIMER = onStand(-0.1, 0.06, 0.09);
/** The pad's top `h` below the masses' start (0.9 m over the base). */
const PAD = (h: number) => onStand(0.06, 0.9 - h, 0);
const SAVE = labSave([AT_ATWOOD.boardStand.x, 0, AT_ATWOOD.boardStand.z], AT_ATWOOD.board);

// Theory written out here, independently of the game: M = 0.15 kg, Δm = 0.01 kg, h = 0.8 m.
const G = 9.81;
const [M, DM, H] = [0.15, 0.01, 0.8];
const A = (DM * G) / (2 * M + DM);
const T = Math.sqrt((2 * H) / A);

async function expectStation(page: Page, pattern: string) {
  await expectDebug(page, 'Station', `${STATION} ${pattern}`);
}

test('Atwood machine by hand: assemble, balance, rider, pad at h, let go, read the timer, reload', async ({
  page,
}) => {
  test.setTimeout(2_700_000);
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(
    page,
    'idle mass=0.2 extraMass=0.02 dropHeight=0.6 timerResolution=0.001 step 0/8',
  );

  // 1. The board.
  await use(page, aim, AT_ATWOOD.board, AT_ATWOOD.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/8');

  // 2. The pieces from the shelf, fitted in order: the pair is M, the rider Δm.
  for (const name of ['pulley', 'string', 'masses-150', 'rider-10', 'pad', 'timer']) {
    if (name !== 'masses-150') {
      await fit(page, aim, ATWOOD, piece(name));
      continue;
    }
    // Phase N8d: the pair hangs one way round (the rider side facing the student): squared to
    // the stand with the wheel, then E (the aim meets no socket: the step's own mount is used).
    const id = await take(page, aim, ATWOOD, piece(name));
    await squareHeld(page, id, STAND_YAW);
    await aim.at(ATWOOD.fitAt);
    await page.keyboard.press('e');
    await afterFrame(page);
    await expectDebug(page, 'Holding', '—');
  }
  // Phase N8d: the timer's finishing actions, E at it in order: the pad's contact lead into
  // socket A, then the light gate's lead into socket B (unplugged, RUN would go wrong).
  for (const lead of ["Plug the pad's contact lead", "Plug the light gate's lead"]) {
    await press(page, aim, TIMER, pieceFor(page, piece('timer')), lead);
  }
  // Assembled, still idle: h is set by sliding the landing pad (its step), below.
  await expectStation(page, 'idle mass=0.15 extraMass=0.01 dropHeight=0.6 ');

  // 3. Balanced: the trim screw three turns up; the pad dragged down the pole to h = 0.8 m.
  await aimAtBox(page, aim, piece('masses-150'), 'turn-up');
  await expectDebug(page, 'Focus', pieceFor(page, piece('masses-150')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Atwood masses');
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('g');
    await afterFrame(page);
  }
  await dragAt(page, aim, ATWOOD, PAD(0.6), PAD(0.8), 'Drag the Landing pad');
  await expectStation(page, 'configured mass=0.15 extraMass=0.01 dropHeight=0.8 ');

  // 4. The masses let go (E): RUN; balanced, no notice.
  await press(
    page,
    aim,
    MASSES,
    pieceFor(page, piece('masses-150')),
    'Let go of the Atwood masses',
  );
  await expectStation(page, '(running|completed)');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not balanced']);
  await expectStation(page, `completed .*fallTime=${T.toFixed(3)} .*acceleration=${A.toFixed(3)}`);

  // 5. The timer: t and a against theory; no graphs without the rotary sensor.
  await use(page, aim, TIMER, pieceFor(page, piece('timer')), 'Read the results');
  const panel = page.locator('.results-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('tr[data-result="fallTime"] .measured')).toContainText(T.toFixed(3));
  await expect(panel.locator('svg[data-graph]')).toHaveCount(0);
  expect(errors).toEqual([]);

  // 6. Reload and Continue: the assembly comes back, no run.
  // On a tablet from the dock TD: the result beside its theory, the runs kept, the guide's steps.
  const tablet = await openTablet(page, aim, ATWOOD, D_TABLET, roomMiddle(DYNAMICS));
  await expect(tabletPanel(page).locator('tr[data-result="fallTime"] .measured')).toContainText(
    T.toFixed(3),
  );
  await expect(tabletPanel(page).locator('tr[data-result="fallTime"] .theory')).not.toBeEmpty();
  await closeTablet(page, aim, tablet, ATWOOD);

  await aim.at(AT_ATWOOD.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured mass=0.15 extraMass=0.01 dropHeight=0.8 ');
  expect(errors).toEqual([]);
});
