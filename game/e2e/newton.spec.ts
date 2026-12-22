import { expect, type Page, test } from '@playwright/test';
import {
  type HandStation,
  pieceFor,
  putBack,
  squareHeld,
  take as takeFor,
  wingHand,
} from './byHand';
import { frameOf, NEWTON, readBoard } from './station';
import {
  afterFrame,
  Aim,
  approach,
  continueFrom,
  EYE_HEIGHT,
  expectDebug,
  gameFrame,
  handsFree,
  labSave,
  lookAngles,
  menuContinue,
  position,
  SENSITIVITY,
  use,
  type Vec3,
} from './support';

// Phase N2 in the real app: the air track by hand, since Phase N11 on its own bench in Kinematics
// with its parts on shelf NL beside it. Continue from a save in front of the station's board, read
// it; then each piece from its shelf (NL1, NL2, NL3: the piece taken with E) carried to the track
// and fitted (E aimed at the track: its step decides where it goes) — the string first, refused
// before the glider, and put back on its shelf; turn the levelling foot until the track is level,
// slide gate A onto its mark and gate B to x_B, hang the 5 g hanger and a 5 g rider (the hanging
// mass is everything hung, added up), put a 0.1 kg pair on the glider, draw the glider back against
// the launcher with the left button and let go (RUN). The timer reads the gate times, speeds and a
// (no graphs without the motion sensor: a reading needs its instrument); with the sensor fitted,
// the graphs. Reload and Continue: the assembly comes back fitted. No developer scene jump. Points:
// the track's frame as it stands at work on its bench (e2e/station.ts), the stock's own layout.

const STATION = NEWTON.id;
const piece = (name: string) => NEWTON.piece(`newton-${name}`);
/** The track as it stands at work on its bench: its frame (its +x towards the pulley end). */
const TRACK = frameOf(STATION);
const TRACK_BASE = NEWTON.apparatus.position[1];
/** A point of the track at `along` m from the card's start, `up` m over the bench top, `out` m
 * towards the player's side. */
const onTrack = (along: number, up: number, out = 0): Vec3 =>
  TRACK.at(-0.45 + along, TRACK_BASE + up, out);
/** The track's axis in the world (the way `along` grows). */
const AXIS = TRACK.axis(1, 0, 0);
/**
 * Before the track, facing it, 1.63 m out from the bench's centre line (the drags below are worked
 * for a view from there: 1 px of turn is about 4 mm along the track).
 */
const AT_TRACK = NEWTON.floor(0, 1.633);
/** The track's beam towards its far end, clear of every piece: aimed at to fit a held piece. */
const BEAM: Vec3 = onTrack(1.15, 0.06, 0.03);
/** The levelling foot's knob (beside the near foot, on the player's side). */
const FOOT: Vec3 = onTrack(-0.09, 0.02, 0.06);
/** The timer on the bench by the track, past gate B (Phase N8c: its mount at x 0.45 m), its front. */
const TIMER: Vec3 = onTrack(0.9, 0.06, 0.19);
const GLIDER_UP = 0.12;
const GATE_UP = 0.14;
const HAND: HandStation = { ...wingHand(NEWTON, BEAM), stand: AT_TRACK };

// Theory written out here, independently of the game: M = 0.3 kg, m = 0.01 kg (hanger + rider),
// gates at 0.2 m and x_B = 0.5 m, a 0.1 m card, the launcher's push 0.3 m/s.
const G = 9.81;
const [M, m, XA, XB, L, U] = [0.3, 0.01, 0.2, 0.5, 0.1, 0.3];
const A = (m * G) / (M + m);
const at = (s: number) => (-U + Math.sqrt(U * U + 2 * A * s)) / A;
const SPEED_B = L / (at(XB + L / 2) - at(XB - L / 2));
/**
 * The speed gate A times standing `dx` m off its mark. Since Phase N8b it times where it stands,
 * and a residual within its standard (±3 mm) counts (never adjusted): dragged onto its mark by the
 * view it lands within it, so its speed is checked against that range, and a against the timer's
 * own working (x_A = 0.20 m) from the speed it read.
 */
const speedAAt = (dx: number) => L / (at(XA + dx + L / 2) - at(XA + dx - L / 2));
const GATE_A_STANDARD = 0.003;
const measuredFrom = (speedA: number) => (SPEED_B ** 2 - speedA ** 2) / (2 * (XB - XA));

/** A player in front of the air track's board; the track at work on its bench. */
const SAVE = labSave([NEWTON.boardStand.x, 0, NEWTON.boardStand.z], NEWTON.board);

async function expectStation(page: Page, pattern: string) {
  await expectDebug(page, 'Station', `${STATION} ${pattern}`);
}

/** Fetches a piece from its shelf beside the bench, carries it to the track and aims at its beam. */
async function take(page: Page, aim: Aim, name: string) {
  await takeFor(page, aim, HAND, piece(name));
}

/** The track's heading (°), as it stands at work. */
const TRACK_YAW = TRACK.degrees;
/**
 * Phase N8b: the pieces fitted in detail — squared to the track before they go on: the glider and
 * the gates either way along it (refused across), the pulley the right way round (its wheel out
 * over the bench's end; turned back over the bench its hanger would rest there and pull nothing).
 */
const SQUARED: Record<string, boolean> = {
  glider: true,
  'gate-a': true,
  'gate-b': true,
  pulley: false,
};

/** Takes a piece and fits it on the track (E aimed at its beam: its step decides where). */
async function fit(page: Page, aim: Aim, name: string) {
  await take(page, aim, name);
  const either = SQUARED[name];
  if (either !== undefined) {
    await squareHeld(page, pieceFor(page, piece(name)), TRACK_YAW, either);
    await aim.at(BEAM);
    await expectDebug(page, 'Focus', STATION);
  }
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectDebug(page, 'Holding', '—');
  await handsFree(page); // fitted with both hands: they come back first
}

/**
 * Turns the view to `point` with the button held (mouse deltas to the captured pointer), from where
 * the player stands now (the panel's centimetres): aimed as if from AT_TRACK while standing 0.26 m
 * off it, gate A's 15 mm drag went 4.5 cm, onto its range's end — and since Phase N8b gate A's slide
 * shifts the run (its speed came out 4 % low).
 */
async function dragTo(page: Page, aim: Aim, point: Vec3) {
  const [yaw, pitch] = lookAngles(await position(page), point);
  await turnBy(page, aim, (aim.yaw - yaw) / SENSITIVITY, (aim.pitch - pitch) / SENSITIVITY);
}

/**
 * Mouse deltas straight to the captured pointer, then two game frames. A constructed MouseEvent's
 * movementX/Y reach the page as whole pixels, cut towards zero (3.7 → 3, Edge 2026-12-04), so they
 * are rounded here and the view tracked from what was sent: cut, gate A's drag landed up to 1 px
 * short (2.5 mrad, ~4 mm on the track from AT_TRACK), past its ±3 mm standard.
 */
async function turnBy(page: Page, aim: Aim, dx: number, dy: number) {
  const x = Math.round(dx);
  const y = Math.round(dy);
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

/**
 * Metres along the track where a view from a player at `from` (yaw, pitch) passes nearest the
 * track's axis — the slide's line, as the game takes a slid piece's place (HandleSystem's
 * valueNearestRay); the axis is taken through the gates' aim height, enough for the difference
 * between two views that look 15 mm apart.
 */
function alongOf(from: Vec3, yaw: number, pitch: number): number {
  const d = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  const o = onTrack(0, GATE_UP);
  const w = [o[0] - from[0], o[1] - (from[1] + EYE_HEIGHT), o[2] - from[2]];
  const dot = (a: readonly number[], c: readonly number[]) =>
    a[0]! * c[0]! + a[1]! * c[1]! + a[2]! * c[2]!;
  // The axis u (the track's +x in the world): along the track is that way.
  const b = dot(AXIS, d);
  const e = dot(d, w);
  return (b * e - dot(AXIS, w)) / (1 - b * b);
}

/**
 * Gate A from its start (0.015 m past its mark: 0.215 m along) onto its mark, 0.200 m, within its
 * standard (±3 mm). The game moves a held piece by how far the view moved along its slide since the
 * grab, so the view goes where it lands nearest the mark — worked from where the grab really looked
 * (the turn there is whole pixels too), and the release's whole pixel chosen that lands nearest:
 * 1 px is about 4 mm along the track from AT_TRACK, so this lands within about 2 mm.
 */
async function slideGateA(page: Page, aim: Aim) {
  await page.waitForTimeout(300); // the 4 Hz debug text
  const here = await position(page);
  await aim.at(onTrack(0.215, GATE_UP), here);
  await expect(page.locator('.hud-prompt')).toContainText('Drag the Light gate A');
  const grabbed = alongOf(here, aim.yaw, aim.pitch);
  const want = grabbed - 0.015; // the view's way along that takes 0.215 to 0.200
  await page.mouse.down();
  await gameFrame(page);
  const [yaw, pitch] = lookAngles(here, onTrack(want, GATE_UP));
  const y = Math.round((aim.pitch - pitch) / SENSITIVITY);
  const ideal = (aim.yaw - yaw) / SENSITIVITY;
  let x = Math.round(ideal);
  let off = Infinity;
  for (let px = Math.floor(ideal) - 1; px <= Math.ceil(ideal) + 1; px++) {
    const miss = Math.abs(
      alongOf(here, aim.yaw - px * SENSITIVITY, aim.pitch - y * SENSITIVITY) - want,
    );
    if (miss < off) [x, off] = [px, miss];
  }
  await turnBy(page, aim, x, y);
  await page.mouse.up();
  await gameFrame(page);
}

test('air track by hand: assemble, level, gates, hang the masses, let go, read the timer, the sensor, reload', async ({
  page,
}) => {
  test.setTimeout(1_500_000); // fifteen trips to the shelf beside the bench at a few frames a second
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  // The view exactly as saved (the panel shows whole degrees, up to 0.5° off: the drags and the
  // small targets of this test are aimed from it).
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  await expectStation(
    page,
    'idle hangingMass=0 gliderMass=0.2 gateB=0.6 timerResolution=0.001 step 0/7',
  );

  // 1. The board over the track.
  await readBoard(page, aim, NEWTON);
  await expectStation(page, 'idle .* step 1/7');

  // 2. Out of order: the string before the glider is refused with the reason, kept in the hand;
  // then put back on its shelf (E aimed at it) and the assembly done in order.
  await take(page, aim, 'string');
  await page.keyboard.press('e');
  await expect(page.locator('.hud-toast.warn').last()).toHaveText(
    'Put the glider on the track first.',
  );
  await expectDebug(page, 'Holding', pieceFor(page, piece('string')));
  await putBack(page, aim, piece('string'), HAND); // "Put it back on shelf NL3"
  for (const name of [
    'foot',
    'blower',
    'hose',
    'glider',
    'pulley',
    'string',
    'gate-a',
    'gate-b',
    'timer',
  ]) {
    await fit(page, aim, name);
  }
  // Every piece fitted, but not ready to run yet: gate B's position is a setting made by sliding it
  // (its step gates RUN; the adjustments do not, D5).
  await expectStation(page, 'idle hangingMass=0 .* step 2/7');
  // Phase N8b: both gates' leads plugged into the timer, each into its own socket (E: the timer's
  // finishing actions come ahead of its own; left out, a gate would time nothing).
  await approach(page, aim, AT_TRACK.x, AT_TRACK.z);
  await aim.at(TIMER);
  await expect(page.locator('.hud-prompt')).toContainText(
    "Plug gate A's lead into the timer's socket A",
  );
  await page.keyboard.press('e');
  await afterFrame(page);
  await expect(page.locator('.hud-prompt')).toContainText(
    "Plug gate B's lead into the timer's socket B",
  );
  await page.keyboard.press('e');
  await afterFrame(page);
  await expect(page.locator('.hud-prompt')).not.toContainText('Plug gate');

  // 3. The levelling foot turned down to level (360° off, a quarter turn a press); gate A slid
  // 15 mm onto its mark; gate B slid to x_B = 0.5 m.
  await approach(page, aim, AT_TRACK.x, AT_TRACK.z);
  await aim.at(FOOT);
  await expectDebug(page, 'Focus', piece('foot'));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Levelling screw foot');
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('g');
    await afterFrame(page);
  }
  await expectStation(page, 'idle .* step 3/7');
  await slideGateA(page, aim);
  await drag(page, aim, onTrack(0.6, GATE_UP), onTrack(0.49, GATE_UP), 'Drag the Light gate B');
  await expectStation(page, 'configured hangingMass=0 gliderMass=0.2 gateB=0.5 .* step 4/7');

  // 4. The hanger (5 g) and a 5 g rider on the string: 10 g hung, added up; a 0.1 kg pair on the
  // glider: M = 0.3 kg.
  await fit(page, aim, 'hanger');
  await expectStation(page, 'configured hangingMass=0.005 ');
  await fit(page, aim, 'rider-1');
  await fit(page, aim, 'glider-mass-1');
  await expectStation(page, 'configured hangingMass=0.01 gliderMass=0.3 gateB=0.5 ');

  // 5. The glider drawn back against the launcher and let go: RUN. Adjusted, no notice is raised.
  await approach(page, aim, AT_TRACK.x, AT_TRACK.z);
  await aim.at(onTrack(0, GLIDER_UP));
  await expect(page.locator('.hud-prompt')).toContainText('Drag the Glider');
  await page.mouse.down();
  await gameFrame(page);
  await dragTo(page, aim, onTrack(-0.3, GLIDER_UP));
  await page.mouse.up();
  await expectStation(page, '(running|completed)');
  // Each notice on its own: a list is matched against the toasts in order, one by one, so a list
  // of two passes with a single toast warning 'off its mark'.
  for (const notice of ['not level', 'off its mark']) {
    await expect(page.locator('.hud-toast.warn', { hasText: notice })).toHaveCount(0);
  }
  await expectStation(
    page,
    `completed .* speedB=${SPEED_B.toFixed(3)} .* acceleration=${A.toFixed(3)} step 5/7`,
  );
  const line = await page.locator('.debug-text').innerText();
  const speedA = Number(/speedA=([\d.]+)/.exec(line)?.[1]);
  const measured = Number(/measuredAcceleration=([\d.]+)/.exec(line)?.[1]);
  expect(speedA).toBeGreaterThanOrEqual(Number(speedAAt(-GATE_A_STANDARD).toFixed(3)));
  expect(speedA).toBeLessThanOrEqual(Number(speedAAt(GATE_A_STANDARD).toFixed(3)));
  // The timer's a from its own speeds: both shown to 3 decimals, so a recomputed from the rounded
  // speedA may be off by 0.0005 plus 0.0005·speedA/(XB-XA) (0.0011 seen on 2026-12-07): within 0.002.
  expect(Math.abs(measured - measuredFrom(speedA))).toBeLessThan(0.002);

  // 6. The timer: the speeds and a against theory, no graphs (no motion sensor fitted).
  await use(page, aim, TIMER, pieceFor(page, piece('timer')), 'Read the results');
  const panel = page.locator('.results-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('tr[data-result="speedA"] .measured')).toContainText(
    speedA.toFixed(3),
  );
  await expect(panel.locator('tr[data-result="measuredAcceleration"] .measured')).toContainText(
    measured.toFixed(3),
  );
  await expect(panel.locator('svg[data-graph]')).toHaveCount(0);
  await expect(panel).toContainText('Fit the Motion sensor to see its graphs.');
  await expectStation(page, 'completed .* step 6/7');

  // 7. Steady the glider (RESET: it stays where the run left it, past gate B), fit the motion
  // sensor behind the launcher, draw it back and let go again: the graphs.
  const end = onTrack(XB + L / 2, GLIDER_UP);
  await aim.at(end);
  await expect(panel).toBeHidden();
  await expect(page.locator('.hud-prompt')).toContainText('Steady the Air-track glider');
  await page.keyboard.press('e');
  await expectStation(page, 'configured .* step 7/7');
  await fit(page, aim, 'motion-sensor');
  await drag(page, aim, end, onTrack(-0.3, GLIDER_UP), 'Drag the Glider');
  await expectStation(page, '(running|completed)');
  await expectStation(page, 'completed hangingMass=0.01 gliderMass=0.3 gateB=0.5');
  await use(page, aim, TIMER, pieceFor(page, piece('timer')), 'Read the results');
  await expect(panel.locator('svg[data-graph]')).toHaveCount(2);
  expect(errors).toEqual([]);

  // 8. Reload and Continue: the pieces come back fitted, the masses still hung, no run.
  await aim.at(NEWTON.at(0, EYE_HEIGHT, 0.633)); // towards the bench
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured hangingMass=0.01 gliderMass=0.3 gateB=0.5');
  expect(errors).toEqual([]);
});
