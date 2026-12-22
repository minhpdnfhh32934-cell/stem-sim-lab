import { expect, type Page, test } from '@playwright/test';
import {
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
import { D_TABLET, DYNAMICS, frameOf, LEVER as AT_LEVER, roomMiddle } from './station';
import {
  afterFrame,
  Aim,
  continueFrom,
  EYE_HEIGHT,
  expectDebug,
  labSave,
  menuContinue,
  use,
  type Vec3,
} from './support';

// Phase N3 in the real app: the moment of a force by hand, since N11 phase 2a (2026-12-14) at work
// on its own bench in the Dynamics room with its parts on shelf MF beside it. Continue from a save
// before the lever's board and read it; the bar and its nut (MF2), the left hanger and a 50 g mass,
// the right hanger (MF3), fitted (E aimed at the pivot post); the empty bar balanced (its nut three
// turns down, F); the left hanger dragged to 15 cm, the right to 30 cm: m1·d1 = m2·d2
// (0.1 × 0.15 = 0.05 × 0.3); the bar let go (RUN, E): it stays level. Reload and Continue. Points:
// the post's frame as it stands at work (e2e/station.ts), its pivot 0.42 m over the bench.
//
// Phase N8d: the pieces are fitted in detail (LeverStation.test's `fit`): each taken and aimed at its
// socket — the bar at the pivot's `bar` socket (keyed: squared to the post with the wheel, the right
// way round; the pivot's other hole, `bar-hole`, is 5 cm off and is the mistake), the nut at the
// bar's `nut` end, the hangers at the bar's `left` (0.15 m) and `right` (0.25 m) sockets — then E.
// Fitted, the lever is still idle (RUN waits for d1 and d2: the hangers' slide steps); it is
// configured only once both hangers have been taken by their hooks below.

const STATION = AT_LEVER.id;
const piece = (name: string) => AT_LEVER.piece(`lever-${name}`);
const POST = frameOf(STATION);
const BASE = AT_LEVER.apparatus.position[1];
const PIVOT_Y = BASE + 0.42;
/** A point along the bar, `d` m right of the pivot (its own +x). */
const onBar = (d: number, down = 0): Vec3 => POST.at(d, PIVOT_Y - down, 0.02);
const LEVER: HandStation = wingHand(AT_LEVER, POST.at(0, BASE + 0.2, 0.03)); // the post below the pivot
const SAVE = labSave([AT_LEVER.boardStand.x, 0, AT_LEVER.boardStand.z], AT_LEVER.board);
const G = 9.81;
/** The post's (and the bar's) heading (°). */
const POST_YAW = POST.degrees;
/** Each piece's socket (its mount's centre as the fit aims it), and how it must be squared. */
const SOCKETS: Record<string, { at: Vec3; square?: boolean }> = {
  bar: { at: POST.at(0, PIVOT_Y, 0.006), square: true }, // keyed: the right way round
  nut: { at: onBar(0.3) }, // the bar's threaded end: any way
  'hanger-left': { at: onBar(-0.15, 0.0125) }, // the left socket at its start, 0.15 m
  'hanger-right': { at: onBar(0.25, 0.0125) }, // the right socket at its start, 0.25 m
};

async function expectStation(page: Page, pattern: string) {
  await expectDebug(page, 'Station', `${STATION} ${pattern}`);
}

test('lever by hand: bar, nut balanced, hangers and masses, slid to balance, let go, reload', async ({
  page,
}) => {
  test.setTimeout(1_800_000);
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(page, 'idle mass1=0.1 distance1=0.15 mass2=0.05 distance2=0.25 step 0/8');
  await use(page, aim, AT_LEVER.board, AT_LEVER.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/8');

  for (const name of ['bar', 'nut', 'hanger-left', 'hanger-right', 'mass-left-1']) {
    const socket = SOCKETS[name];
    if (!socket) {
      await fit(page, aim, LEVER, piece(name)); // the mass goes on its hanger where its step says
      continue;
    }
    const id = await take(page, aim, LEVER, piece(name));
    if (socket.square) await squareHeld(page, id, POST_YAW);
    // Aimed at the socket: the bar's own piece is what the nut and hangers are aimed at, so the
    // prompt there is not checked, only that the piece went (the hands empty).
    await aim.at(socket.at);
    await page.keyboard.press('e');
    await afterFrame(page);
    await expectDebug(page, 'Holding', '—');
  }
  // Assembled, still idle: d1 and d2 are set by sliding the hangers (their steps), below.
  await expectStation(page, 'idle mass1=0.1 distance1=0.15 mass2=0.05 ');

  // The empty bar's nut, three quarter turns down (F); the hangers slid along the bar.
  await press(
    page,
    aim,
    onBar(0.3),
    pieceFor(page, piece('nut')),
    'Turn the Balancing nut',
    'g',
    3,
  );
  // Each hanger taken by its hook, 17.5 mm over the pivot, above the bar: lower down, the 50 g mass
  // on its plate (wider than the hanger, in front of it) is what the view meets.
  await dragAt(
    page,
    aim,
    LEVER,
    onBar(-0.15, -0.0175),
    onBar(-0.15, -0.0175),
    'Drag the Left hanger',
  );
  await dragAt(
    page,
    aim,
    LEVER,
    onBar(0.25, -0.0175),
    onBar(0.3, -0.0175),
    'Drag the Right hanger',
  );
  await expectStation(page, 'configured mass1=0.1 distance1=0.15 mass2=0.05 distance2=0.3 ');

  // RUN: the bar let go (E); balanced, it stays level; no notice.
  await press(page, aim, onBar(-0.05), pieceFor(page, piece('bar')), 'Let go of the Lever bar');
  await expectStation(page, '(running|completed)');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not balanced']);
  await expectStation(
    page,
    `completed .*moment1=${(0.1 * G * 0.15).toFixed(3)} .*moment2=${(0.05 * G * 0.3).toFixed(3)}`,
  );
  expect(errors).toEqual([]);

  // On a tablet from the dock TD: the result beside its theory, the runs kept, the guide's steps.
  const tablet = await openTablet(page, aim, LEVER, D_TABLET, roomMiddle(DYNAMICS));
  await expect(tabletPanel(page).locator('tr[data-result="moment1"] .measured')).toContainText(
    (0.1 * G * 0.15).toFixed(3),
  );
  await expect(tabletPanel(page).locator('tr[data-result="moment1"] .theory')).not.toBeEmpty();
  await closeTablet(page, aim, tablet, LEVER);

  await aim.at(AT_LEVER.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured mass1=0.1 distance1=0.15 mass2=0.05 distance2=0.3 ');
  expect(errors).toEqual([]);
});
