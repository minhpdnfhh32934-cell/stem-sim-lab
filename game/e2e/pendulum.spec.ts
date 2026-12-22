import { expect, type Page, test } from '@playwright/test';
import { type HandStation, pieceFor, putBack, squareHeld, take } from './byHand';
import { PENDULUM } from './station';
import {
  afterFrame,
  Aim,
  approach,
  continueFrom,
  expectDebug,
  gameFrame,
  handsFree,
  labSave,
  lookAngles,
  menuContinue,
  pendulumPeriod30,
  PENDULUM_RUN_MS,
  position,
  SENSITIVITY,
  use,
  type Vec3,
} from './support';

// Phase N2 in the real app: the pendulum by hand, since N11 phase 3 (2026-12-15) on its gantry's
// floor bay before the east wall of the Oscillations & Waves room, its pieces on shelf PD beside it
// (PD1–PD3: the piece taken with E). Continue from a save before its board and read it; then each
// piece from its shelf carried to the gantry and fitted (E aimed at the frame: its step decides
// where it goes) — the chuck first, refused before the clamp, and put back on its shelf. Drag the
// string to set L on the scale, turn the protractor to its zero, slide the light gate under the
// pivot, draw the bob aside with the left button and let go (RUN). The timer reads the period (no
// graphs without the rotary sensor: a reading needs its instrument); with the sensor fitted, the
// graphs. Reload and Continue: the assembly comes back fitted. No developer scene jump; software
// WebGL. Written blind (no Playwright on the shared machine): every point is of the gantry's frame
// (e2e/station.ts `PENDULUM`: turned −π/2 as it stood in the old hall's corner, its swing along the
// world's z), the old corner's offsets kept.

const STATION_ID = PENDULUM.id;
const piece = (name: string) => PENDULUM.piece(`pendulum-${name}`);
const FRAME = PENDULUM.frame;
const PIVOT: Vec3 = FRAME.at(0, 3.6, 0);
/** Before the frame, a little aside of its swing (the old corner's offset). */
const AT_FRAME = FRAME.floor(0.7, 1.2);
/** Under the protractor (3.39 m up behind the pivot): within reach looking up. */
const UNDER = FRAME.floor(0.4, 0.7);
/**
 * The frame's base, aimed at to fit a held piece: clear of the timer's socket (Phase N8a: a held
 * piece goes on the socket the aim meets — aimed at the timer's, the clamp was refused).
 */
const FRAME_BASE: Vec3 = FRAME.at(0, 0.06, 0.15);
const TIMER: Vec3 = FRAME.at(0, 0.13, 0.45);
const PROTRACTOR: Vec3 = FRAME.at(0, 3.39, -0.09);
/**
 * Worked from beside the frame; to its shelf PD (north along the wall) round the base's north end,
 * clear of the gantry's front post.
 */
const GANTRY: HandStation = {
  id: STATION_ID,
  stand: AT_FRAME,
  toShelf: () => [[FRAME.floor(-2.2, 1.2).x, FRAME.floor(-2.2, 1.2).z]],
  wayOut: 0,
  fitAt: FRAME_BASE,
};

// Theory written out here, independently of the game: L = 1.5 m, θ₀ = 30°, Earth.
const PERIOD = pendulumPeriod30(1.5, 9.81);

/** A player in Waves before the pendulum's board, facing it. */
const SAVE = labSave([PENDULUM.boardStand.x, 0, PENDULUM.boardStand.z], PENDULUM.board);

async function expectStation(page: Page, pattern: string, timeout?: number) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

/** The frame's heading (°): its placement's rotationY, −π/2. */
const FRAME_YAW = FRAME.degrees;
/**
 * Phase N8b: the pieces fitted in detail — squared to the frame before they go on: the clamp and
 * the protractor one way only, the light gate either way across the swing (refused along it).
 */
const SQUARED: Record<string, boolean> = {
  'boss-clamp': false,
  protractor: false,
  'light-gate': true,
};

/** Fetches a piece from shelf PD and fits it on the frame (E aimed at its base). */
async function fit(page: Page, aim: Aim, name: string) {
  const id = await take(page, aim, GANTRY, piece(name));
  const either = SQUARED[name];
  if (either !== undefined) {
    await squareHeld(page, id, FRAME_YAW, either);
    await aim.at(FRAME_BASE);
    await expectDebug(page, 'Focus', STATION_ID);
  }
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectDebug(page, 'Holding', '—');
  await handsFree(page); // fitted with both hands: they come back first
}

/**
 * Turns the view to `point` with the button held (mouse deltas to the captured pointer), from
 * where the player stands now (the panel's centimetres): the bob is drawn to where the view meets
 * its swing, and aimed as if from AT_FRAME while standing 0.27 m off it went to 25°, not 30°.
 */
async function dragTo(page: Page, aim: Aim, point: Vec3) {
  const [yaw, pitch] = lookAngles(await position(page), point);
  // A constructed MouseEvent's movementX/Y reach the page as whole pixels, cut towards zero
  // (3.7 → 3, Edge 2026-12-04): rounded here, and the view tracked from what was sent.
  const x = Math.round((aim.yaw - yaw) / SENSITIVITY);
  const y = Math.round((aim.pitch - pitch) / SENSITIVITY);
  await page.evaluate(
    ({ x, y }) =>
      document.dispatchEvent(new MouseEvent('mousemove', { movementX: x, movementY: y })),
    { x, y },
  );
  aim.yaw -= x * SENSITIVITY;
  aim.pitch -= y * SENSITIVITY;
  await gameFrame(page);
  await gameFrame(page);
}

/** Holds the left button on `part`, drags the view to `point`, lets go. */
async function drag(page: Page, aim: Aim, part: Vec3, point: Vec3, prompt: string) {
  await aim.at(part);
  await expect(page.locator('.hud-prompt')).toContainText(prompt);
  await page.mouse.down();
  await gameFrame(page);
  await dragTo(page, aim, point);
  await page.mouse.up();
  await gameFrame(page);
}

const swingPoint = (length: number, degrees: number): Vec3 => [
  PIVOT[0],
  PIVOT[1] - length * Math.cos((degrees * Math.PI) / 180),
  PIVOT[2] + length * Math.sin((degrees * Math.PI) / 180),
];
/** The bob's upper half at L, `degrees` out on its swing (hanging, the light gate just under it). */
const bobTop = (length: number, degrees = 0): Vec3 => {
  const [x, y, z] = swingPoint(length, degrees);
  return [x, y + 0.03, z];
};

test('pendulum by hand: assemble, set L, zero, align, let go, read the timer, the sensor, reload', async ({
  page,
}) => {
  // Nine walks to the shelf and back at SwiftShader's few frames a second (the old hall's cabinets
  // took 20–25 min). 45 min, as newton.spec has.
  test.setTimeout(2_700_000);
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  // The view exactly as saved (the panel shows whole degrees, up to 0.5° off: the drags and the
  // small targets of this test are aimed from it).
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  // The debug panel follows the station with a part nearest the player: before its board, the
  // pendulum (the board is part of it).
  await expectStation(page, 'idle length=1 angle=10 gravity=9.81 resolution=0.01 step 0/6');

  // 1. The board on the east wall, south of the swing.
  await use(page, aim, PENDULUM.board, PENDULUM.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/6');

  // 2. Out of order: the chuck before the clamp is refused with the reason, kept in the hand;
  // then put back on its shelf (E aimed at it) and the assembly done in order.
  await take(page, aim, GANTRY, piece('chuck'));
  await page.keyboard.press('e');
  await expect(page.locator('.hud-toast.warn').last()).toHaveText(
    "First fit the boss and clamp under the frame's beam.",
  );
  await expectDebug(page, 'Holding', piece('chuck'));
  await putBack(page, aim, piece('chuck'), GANTRY); // "Put it back on shelf PD2"
  for (const piece of [
    'boss-clamp',
    'chuck',
    'string',
    'bob',
    'protractor',
    'light-gate',
    'timer',
  ]) {
    await fit(page, aim, piece);
  }
  // Every piece fitted, but not ready to run yet: L is a setting made by sliding the string down
  // its scale (its step gates RUN; the adjustments do not, D5).
  await expectStation(page, 'idle length=1 .* step 2/6');
  // Phase N8b: the light gate's lead plugged into the timer (E: its finishing action comes ahead of
  // reading it; left out, the period would never be timed).
  await aim.at(TIMER);
  await expect(page.locator('.hud-prompt')).toContainText(
    "Plug the light gate's lead into the timer",
  );
  await page.keyboard.press('e');
  await afterFrame(page);
  await expect(page.locator('.hud-prompt')).not.toContainText('Plug the light gate');

  // 3. The string dragged down the scale to 1.5 m; the protractor zeroed (4° off: eight turns
  // down); the light gate slid under the pivot.
  // The string goes with the hand from where it was taken (HandleSystem: the value at the grab
  // plus how far the view has moved along the scale), not to where the view ends: taken at 0.84 m
  // below the pivot with L = 1 m, it is drawn 0.5 m further down, and L (in steps of 0.25 m) is
  // 1.5 m. Drawn on to 1.5 m below the pivot (0.66 m), L became 1.75 m.
  await approach(page, aim, AT_FRAME.x, AT_FRAME.z);
  await drag(page, aim, swingPoint(0.84, 0), swingPoint(0.84 + 0.5, 0), 'Drag the String');
  await expectStation(page, 'configured length=1.5 angle=10 .* step 3/6');
  await approach(page, aim, UNDER.x, UNDER.z);
  await aim.at(PROTRACTOR);
  await expectDebug(page, 'Focus', piece('protractor'));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Protractor');
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('g');
    await afterFrame(page);
  }
  await approach(page, aim, AT_FRAME.x, AT_FRAME.z);
  // Phase N8c: the gate's U round the bob's bottom (its beam 1 cm above the bob's lowest point,
  // its centre 0.095 m under the bob's): taken by its bridge, under the bob (the U's gap aims through).
  const gate: Vec3 = [PIVOT[0], PIVOT[1] - 1.5 - 0.15, PIVOT[2] + 0.12];
  await drag(page, aim, gate, [gate[0], gate[1], PIVOT[2]], 'Drag the Light gate');

  // 4. The bob drawn to the protractor's 30° mark and let go: RUN, three full swings. Adjusted,
  // no notice is raised.
  await aim.at(bobTop(1.5));
  await expect(page.locator('.hud-prompt')).toContainText('Drag the Bob');
  await page.mouse.down();
  await gameFrame(page);
  await dragTo(page, aim, swingPoint(1.5, 30));
  await expectStation(page, 'configured length=1.5 angle=30 gravity=9.81');
  await page.mouse.up();
  await expectStation(page, 'running');
  // Each notice on its own: a list is matched against the toasts in order, one by one, so a list
  // of two passes with a single toast warning of either.
  for (const notice of ['not zeroed', 'lowest point']) {
    await expect(page.locator('.hud-toast.warn', { hasText: notice })).toHaveCount(0);
  }
  await expectStation(page, 'completed .*step 4/6', PENDULUM_RUN_MS);
  // Phase N8b: the run goes as the hand set the gate. Aligned within its 1 cm, a gate a little aside
  // times half swings that alternate long and short, and three swings (five half swings between the
  // first and last cut) are off by 0.4 ms a millimetre here (L 1.5 m, 30°): within 4 ms of the swing.
  const text = await page.locator('.debug-text').innerText();
  const timed = / period-small-angle=([\d.]+) period=([\d.]+) /.exec(text);
  expect(timed, 'the periods on the Station line').not.toBeNull();
  for (const v of timed!.slice(1)) expect(Math.abs(Number(v) - PERIOD)).toBeLessThanOrEqual(0.004);

  // 5. The timer: the period against theory, no graphs (no rotary sensor fitted).
  await use(page, aim, TIMER, pieceFor(page, piece('timer')), 'Read the results');
  const panel = page.locator('.results-panel');
  await expect(panel).toBeVisible();
  // The period the run timed (within 4 ms of the swing's, above), as the Station line has it — not
  // the theory's three decimals (2.499 s against 2.500 s on the GPU, 2026-12-04).
  await expect(panel.locator('tr[data-result="period"] .measured')).toHaveText(`${timed![2]} s`);
  await expect(panel.locator('tr[data-result="amplitude"]')).toHaveCount(0);
  await expect(panel.locator('svg[data-graph]')).toHaveCount(0);
  await expect(panel).toContainText('Fit the Rotary sensor to see its graphs.');
  await expectStation(page, 'completed .* step 5/6');

  // 6. Steady the bob (RESET), fit the rotary sensor on the chuck, run again: the graphs. The run
  // ends after three whole swings, the bob drawn where it is then: back at 30° (θ = 0.524 rad), where
  // it is aimed at to steady it; steadied, it hangs.
  await aim.at(bobTop(1.5, 30));
  await expect(panel).toBeHidden();
  await expect(page.locator('.hud-prompt')).toContainText('Steady the Pendulum bob');
  await page.keyboard.press('e');
  await expectStation(page, 'configured length=1.5 angle=30 .* step 6/6');
  await fit(page, aim, 'rotary-sensor');
  await approach(page, aim, AT_FRAME.x, AT_FRAME.z);
  await aim.at(bobTop(1.5));
  await page.mouse.down();
  await gameFrame(page);
  await dragTo(page, aim, swingPoint(1.5, 20));
  await page.mouse.up();
  await expectStation(page, 'running');
  await expectStation(page, 'completed length=1.5 angle=20', PENDULUM_RUN_MS);
  await use(page, aim, TIMER, pieceFor(page, piece('timer')), 'Read the results');
  await expect(panel.locator('svg[data-graph]')).toHaveCount(4);
  expect(errors).toEqual([]);

  // 7. Reload and Continue: the pieces come back fitted, the settings kept, no run.
  await approach(page, aim, AT_FRAME.x, AT_FRAME.z); // the pendulum the nearest station after it
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured length=1.5 angle=20 gravity=9.81');
  expect(errors).toEqual([]);
});
