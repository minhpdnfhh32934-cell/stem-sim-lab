import { expect, type Page, test } from '@playwright/test';
import {
  drag,
  dragAlong,
  fitHeld,
  type HandStation,
  pieceFor,
  press,
  squareHeld,
  take,
} from './byHand';
import { Frame, K_TEACHER, NEWTON, onTrack, SPEED } from './station';
import {
  afterFrame,
  Aim,
  approach,
  continueFrom,
  expectDebug,
  EYE_HEIGHT,
  labSave,
  position,
  use,
  type Vec3,
} from './support';

// Phase N7a in the real app, the free bench: an apparatus is portable — taken up, carried, turned
// with the mouse wheel and set down on any bench, where it snaps to the bench's work position and
// works. Since Phase N11 (every apparatus starts at work on its own bench in Kinematics): the air
// track is taken up from its bench (G: its first action is Assemble), carried to the room's
// demonstration bench (its steel ball moved off first), turned with the wheel to lie along it (six
// 15° steps a quarter turn) and set down (E): it snaps to that bench's work position. The photogate
// rail is taken up from its bench, carried to the air track's bench, now free, and set down there:
// it snaps to its work position; one wheel step turns it 15° where it stands and one back; then it
// is assembled there from its own shelf MS (block, magnet and ball, the gates, the timer), its gates
// set and RUN (the electromagnet switched off): the speeds as at its own bench. Points from the
// content (e2e/station.ts), headings read on the debug panel's Dynamic lines.

const TRACK = NEWTON.id;
const RAIL = SPEED.id;
const piece = (name: string) => SPEED.piece(`speed-${name}`);
const DEMO = K_TEACHER.demoBench;
/** The demonstration bench's work position (its middle) and its students' side. */
const DEMO_AT = DEMO.floor(0, 0);
const AT_DEMO = DEMO.floor(-0.4, 0.85);
/** The air track's bench's work position, 0.133 m before its centre line. */
const NEWTON_AT = NEWTON.floor(0, 0.1333);
/** Down the middle of Kinematics, clear of every station: the way between its two ends. */
const AISLE_X = DEMO.x + 1.9;
const BALL = `${NEWTON.room}/steel-ball`;
const G = 9.81;

/** A player before the demonstration bench, looking at its steel ball. */
const SAVE = labSave([AT_DEMO.x, 0, AT_DEMO.z], DEMO.at(-0.4, 0.94, 0));

async function expectStation(page: Page, id: string, pattern: string) {
  await expectDebug(page, 'Station', `${id} ${pattern}`);
}

/** Where a dynamic body stands and its heading (°), read on the debug panel's Dynamic lines. */
async function poseOf(page: Page, id: string): Promise<{ x: number; z: number; yaw: number }> {
  await page.waitForTimeout(300); // 4 Hz debug text
  const text = await page.locator('.debug-text').innerText();
  const escaped = id.replace(/[/.-]/g, (c) => `\\${c}`);
  const m = new RegExp(
    `${escaped}\\s+(-?[\\d.]+), (-?[\\d.]+), (-?[\\d.]+) m .*yaw (-?\\d+)°`,
  ).exec(text);
  if (!m) throw new Error(`no Dynamic line for ${id}:\n${text}`);
  return { x: Number(m[1]), z: Number(m[3]), yaw: Number(m[4]) };
}

/** The difference b − a of two headings (°), in −180…180. */
const turned = (a: number, b: number) => ((((b - a + 180) % 360) + 360) % 360) - 180;

/** One mouse wheel step (down: +1), its frame acted out. */
async function wheel(page: Page, direction: 1 | -1) {
  await page.mouse.wheel(0, 100 * direction);
  await afterFrame(page);
  await page.waitForTimeout(150);
}

/** Aimed at a bench top point with an apparatus held, E sets it down there. */
async function setDown(page: Page, aim: Aim, point: Vec3) {
  await aim.at(point);
  await expect(page.locator('.hud-prompt')).toContainText('Set down');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectDebug(page, 'Holding', '—');
  await page.waitForTimeout(1500); // lowered and let go at rest
}

/** Down the middle of the room to a floor point, from wherever along it. */
async function along(page: Page, aim: Aim, to: { x: number; z: number }) {
  const here = await position(page);
  await approach(page, aim, AISLE_X, here[2]);
  await approach(page, aim, AISLE_X, to.z);
  await approach(page, aim, to.x, to.z, 0.15);
}

test('free bench: the air track onto the demonstration bench, the rail onto the track’s bench, turned, assembled and run', async ({
  page,
}) => {
  test.setTimeout(1_800_000);
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();

  // 1. The demonstration bench cleared: its steel ball taken up and dropped on the floor beside.
  await use(page, aim, DEMO.at(-0.4, 0.94, 0), BALL, 'Grab');
  await expectDebug(page, 'Holding', BALL);
  await aim.at([AT_DEMO.x + 1.2, 0, AT_DEMO.z]);
  await page.keyboard.press('e'); // Drop
  await expectDebug(page, 'Holding', '—');

  // 2. The air track taken up from its own bench (G: E would open its assembly).
  await along(page, aim, NEWTON.floor(0, 1.633));
  await use(page, aim, onTrack(1.15, 0.06, 0.03), TRACK, 'Grab');
  await expectDebug(page, 'Holding', TRACK);
  await page.waitForTimeout(800); // up into the hands

  // 3. Carried down the room to the demonstration bench; turned with the wheel to lie along it (six
  // steps a quarter turn); set down, it snaps to the bench's middle.
  await along(page, aim, AT_DEMO);
  await aim.at([DEMO_AT.x, EYE_HEIGHT - 0.3, DEMO_AT.z]);
  const carried = await poseOf(page, TRACK);
  for (let i = 0; i < 6; i++) await wheel(page, 1);
  await page.waitForTimeout(1000);
  const turnedHeld = await poseOf(page, TRACK);
  expect(Math.abs(turned(carried.yaw, turnedHeld.yaw) + 90)).toBeLessThanOrEqual(3);
  // Along the bench's length (its frame's x) it lies with its heading the bench's, or half a turn.
  const across = (yaw: number) => Math.abs(Math.sin(((yaw - DEMO.degrees) * Math.PI) / 180));
  if (across(turnedHeld.yaw) > 0.5) {
    for (let i = 0; i < 6; i++) await wheel(page, 1);
    await page.waitForTimeout(1000);
  }
  await setDown(page, aim, DEMO.at(0, 0.9, -0.15));
  await aim.at(DEMO.at(0, 0.95, 0));
  await expectDebug(page, 'Focus', TRACK);
  const track = await poseOf(page, TRACK);
  expect(Math.abs(track.x - DEMO_AT.x)).toBeLessThan(0.02);
  expect(Math.abs(track.z - DEMO_AT.z)).toBeLessThan(0.02);
  expect(across(track.yaw)).toBeLessThan(0.1); // along the bench
  await expectStation(page, TRACK, 'idle');

  // 4. The photogate rail taken up from its bench, carried to the air track's bench (free now) and
  // set down at its middle: it snaps to its work position.
  await along(page, aim, SPEED.stand);
  await use(page, aim, SPEED.onApparatus(-0.3, 0.005, 0.12), RAIL, 'Grab');
  await expectDebug(page, 'Holding', RAIL);
  await page.waitForTimeout(800);
  await along(page, aim, NEWTON.floor(0, 1.433));
  await setDown(page, aim, NEWTON.at(0, 0.9, 0.133 - 0.15));
  await aim.at(NEWTON.at(0, 0.92, 0.133));
  await expectDebug(page, 'Focus', RAIL);
  const set = await poseOf(page, RAIL);
  expect(Math.abs(set.x - NEWTON_AT.x)).toBeLessThan(0.02);
  expect(Math.abs(set.z - NEWTON_AT.z)).toBeLessThan(0.02);

  // 5. One wheel step turns it 15° where it stands (aimed at it), one back.
  await wheel(page, 1);
  await page.waitForTimeout(1200);
  expect(Math.abs(turned(set.yaw, (await poseOf(page, RAIL)).yaw) + 15)).toBeLessThanOrEqual(1);
  await wheel(page, -1);
  await page.waitForTimeout(1200);
  const yaw = (await poseOf(page, RAIL)).yaw;
  expect(Math.abs(turned(set.yaw, yaw))).toBeLessThanOrEqual(1);
  await expectStation(page, RAIL, 'idle angle=10 ');

  // Its own frame as it stands now (from its box's centre, 0.01 m over the bench top).
  const frame = new Frame(set.x, set.z, (yaw * Math.PI) / 180);
  const top = NEWTON.apparatus.position[1] + 0.01;
  const onRail = (x: number, y: number, z = 0): Vec3 => {
    const [wx, , wz] = frame.at(x, 0, z);
    return [wx, top + y, wz];
  };
  const tilted = (x: number, y: number, z = 0): Vec3 => {
    const t = (15 * Math.PI) / 180;
    const [dx, dy] = [x - 0.5, y - 0.01];
    return onRail(
      0.5 + dx * Math.cos(t) + dy * Math.sin(t),
      0.01 - dx * Math.sin(t) + dy * Math.cos(t),
      z,
    );
  };
  const T = {
    base: onRail(-0.3, 0.005, 0.12),
    magnet: (s: number) => tilted(-0.485 + s, 0.023),
    gateA: (s: number) => tilted(-0.16 + s, 0.07),
    gateB: (s: number) => tilted(-0.46 + s, 0.07),
    gateBArm: (s: number) => tilted(-0.46 + s, 0.085, 0.087),
    timer: onRail(0.28, 0.05, 0.09),
  };
  const [a0, a1] = [T.gateA(0), T.gateA(1)];
  const n = Math.hypot(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]);
  const AXIS: Vec3 = [(a1[0] - a0[0]) / n, (a1[1] - a0[1]) / n, (a1[2] - a0[2]) / n];
  const stand = NEWTON.floor(0, 1.433);
  // From the track's bench to the rail's shelf MS and back: down the middle of the room.
  const RAIL_HAND: HandStation = {
    id: RAIL,
    stand,
    toShelf: () => [
      [AISLE_X, stand.z],
      [AISLE_X, SPEED.shelfStand.z],
    ],
    wayOut: 0,
    fitAt: T.base,
  };

  // 6. Assembled there from its own shelf: the 15° block, the electromagnet with its ball, the
  // gates (squared to the rail: either way along it), the timer; both gates' leads into it.
  for (const name of ['block-15', 'magnet', 'ball', 'gate-a', 'gate-b', 'timer']) {
    const id = await take(page, aim, RAIL_HAND, piece(name));
    if (name.startsWith('gate-')) await squareHeld(page, id, yaw, true);
    await fitHeld(page, aim, T.base, RAIL);
  }
  await expectStation(page, RAIL, 'idle angle=15 gateB=0.8 ');
  const timer = pieceFor(page, piece('timer'));
  await press(page, aim, T.timer, timer, "Plug photogate A's lead into the timer's socket A");
  await press(page, aim, T.timer, timer, "Plug photogate B's lead into the timer's socket B");

  // 7. The electromagnet and gate A onto their marks, gate B to x_B = 0.6 m; RUN.
  await approach(page, aim, stand.x, stand.z, 0.15);
  await dragAlong(page, aim, T.magnet(0.015), AXIS, -0.015, 'Drag the Electromagnet');
  await dragAlong(page, aim, T.gateA(0.015), AXIS, -0.015, 'Drag the Photogate A');
  await page.waitForTimeout(300);
  const here = await position(page);
  await aim.at(T.gateBArm(0.8), here);
  const eye: Vec3 = [here[0], here[1] + EYE_HEIGHT, here[2]];
  const dir: Vec3 = [
    -Math.sin(aim.yaw) * Math.cos(aim.pitch),
    Math.sin(aim.pitch),
    -Math.cos(aim.yaw) * Math.cos(aim.pitch),
  ];
  const origin = T.gateB(0);
  const w: Vec3 = [origin[0] - eye[0], origin[1] - eye[1], origin[2] - eye[2]];
  const dot = (p: Vec3, q: Vec3) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const b = dot(AXIS, dir);
  const grabbed = (b * dot(dir, w) - dot(AXIS, w)) / (1 - b * b);
  await drag(
    page,
    aim,
    [stand.x, 0, stand.z],
    T.gateBArm(0.8),
    T.gateB(0.6 + grabbed - 0.8),
    'Drag the Photogate B',
  );
  await expectStation(page, RAIL, 'configured angle=15 gateB=0.6 ');
  await use(page, aim, T.magnet(0), piece('magnet'), 'Switch off the electromagnet');
  // The theory, written out here: a solid ball rolling from rest at 15°, a = (5/7)·g·sin α, a 2 cm
  // ball, gate A 0.30 m and gate B 0.6 m down the rail — the same as at its own bench.
  const A = (5 / 7) * G * Math.sin((15 * Math.PI) / 180);
  const t = (s: number) => Math.sqrt((2 * s) / A);
  const speedB = 0.02 / (t(0.6 + 0.01) - t(0.6 - 0.01));
  await expectStation(page, RAIL, `completed .* speedB=${speedB.toFixed(3)} `);

  // The air track still stands where it was set down on the demonstration bench.
  await along(page, aim, AT_DEMO);
  await aim.at(DEMO.at(0, 0.95, 0));
  await expectDebug(page, 'Focus', TRACK);
  expect(Math.abs((await poseOf(page, TRACK)).x - DEMO_AT.x)).toBeLessThan(0.02);
  expect(errors).toEqual([]);
});
