import { expect, type Page, test } from '@playwright/test';
import { drag, dragAlong, fitHeld, pieceFor, press, squareHeld, take, wingHand } from './byHand';
import { readBoard, SPEED } from './station';
import {
  Aim,
  continueFrom,
  expectDebug,
  EYE_HEIGHT,
  labSave,
  position,
  shot,
  use,
  type Vec3,
} from './support';

// Phase N3 in the real app: measuring speed by hand at the photogate rail, since Phase N11 on its
// own bench in Kinematics with its kit on shelf MS beside it. Continue from a save before its board,
// read it; the rail's kit from MS3, its photogates from MS2 and a timer from MS1, whichever the
// shelves hand out (pieces are interchangeable; each piece taken with E), carried to the rail and
// fitted with E aimed at its base — the 15° angle block under its top end (α is the block chosen),
// the electromagnet with the 2 cm ball held on it, photogates A and B astride the rail, the timer;
// gate A dragged onto its 0.30 m mark, gate B dragged to x_B = 0.6 m (left button held); E on the
// electromagnet switches it off: RUN. The timer reads Δt_A, Δt_B, t_AB and the speeds (E on it).
// Phase N8d: the gates squared to the rail with the wheel (either way along it), both gates' leads
// plugged into the timer (E at it, A's first), the electromagnet slid up to the rail's 0 mark.
// No developer scene jump. Points: the rail's frame as it stands at work on its bench
// (e2e/station.ts; items.json "photogate-rail": its mounts on the flat rail, carried round its low
// end by the block's angle as the rig draws it), and the stock's layout (stock.ts).

const STATION = SPEED.id;
const piece = (name: string) => SPEED.piece(`speed-${name}`);
/** A point of the rail's frame (from its box's centre) in the world. */
const onRail = (x: number, y: number, z = 0): Vec3 => SPEED.onApparatus(x, y, z);
/**
 * A point (x, y) of the flat rail's frame on the rail tilted 15° by its block: turned about the
 * rail's low end (x 0.5 m, on the base 0.01 m above the item's centre), as the hinge carries it.
 */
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
  /** The electromagnet slid s below the rail's 0 mark (its mount's slide). */
  magnet: (s: number) => tilted(-0.485 + s, 0.023),
  gateA: (s: number) => tilted(-0.16 + s, 0.07),
  gateB: (s: number) => tilted(-0.46 + s, 0.07),
  /**
   * Gate B's near arm (the U's side towards the player, light-gate's aimBox at z 0.087 m), its slide
   * s. Its box's centre (gateB) is in the U's open gap: aimed at from the rail's stand, the view goes
   * through the gap to the bench, or grazes an arm, by where the walk stopped to the centimetre
   * (MeasuringSpeedStation.test.ts). The arm is met from all of them.
   */
  gateBArm: (s: number) => tilted(-0.46 + s, 0.085, 0.087),
  timer: onRail(0.28, 0.05, 0.09),
};
/** The rail's slides in the world (a unit vector, the way their slide grows). */
const RAIL_AXIS = ((): Vec3 => {
  const [a, b] = [T.gateA(0), T.gateA(1)];
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const n = Math.hypot(...d);
  return [d[0] / n, d[1] / n, d[2] / n];
})();
/** The pieces that go on either way along the rail, never across (squared with the wheel). */
const SQUARED = new Set(['gate-a', 'gate-b']);
const AT_RAIL = SPEED.stand;
const FROM_RAIL: Vec3 = [AT_RAIL.x, 0, AT_RAIL.z];
/**
 * The value of gate B's slide the view from `here` passes nearest, as the game works it out
 * (HandleSystem's valueNearestRay; the slide's line runs through the gate's box centres, gateB).
 */
function alongGateB(here: Vec3, aim: Aim): number {
  const eye: Vec3 = [here[0], here[1] + EYE_HEIGHT, here[2]];
  const dir: Vec3 = [
    -Math.sin(aim.yaw) * Math.cos(aim.pitch),
    Math.sin(aim.pitch),
    -Math.cos(aim.yaw) * Math.cos(aim.pitch),
  ];
  const origin = T.gateB(0);
  const w: Vec3 = [origin[0] - eye[0], origin[1] - eye[1], origin[2] - eye[2]];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const b = dot(RAIL_AXIS, dir);
  return (b * dot(dir, w) - dot(RAIL_AXIS, w)) / (1 - b * b);
}
const HAND = wingHand(SPEED, T.base);

// Theory written out here, independently of the game: a solid ball rolling from rest down a rail
// at 15°, a = (5/7)·g·sin α; d = 2 cm, gate A 0.30 m and gate B 0.6 m down the rail.
const [D, XA, XB] = [0.02, 0.3, 0.6];
const A = (5 / 7) * 9.81 * Math.sin((15 * Math.PI) / 180);
const t = (s: number) => Math.sqrt((2 * s) / A);
const SPEED_A = D / (t(XA + D / 2) - t(XA - D / 2));
const SPEED_B = D / (t(XB + D / 2) - t(XB - D / 2));
const AVERAGE = (XB - XA) / (t(XB - D / 2) - t(XA - D / 2));

/** A player before the rail's board, facing it. */
const SAVE = labSave([SPEED.boardStand.x, 0, SPEED.boardStand.z], SPEED.board);

async function expectStation(page: Page, pattern: string) {
  await expectDebug(page, 'Station', `${STATION} ${pattern}`);
}

async function fit(page: Page, aim: Aim, name: string, railYaw: number) {
  const id = await take(page, aim, HAND, piece(name));
  if (SQUARED.has(name)) await squareHeld(page, id, railYaw, true);
  await fitHeld(page, aim, T.base, STATION);
}

test('measuring speed by hand: the block, the magnet and ball, the gates, the timer; switch off, read', async ({
  page,
}) => {
  test.setTimeout(1_200_000); // seven trips to the shelf beside the bench at a few fps
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(page, 'idle angle=10 gateB=0.8 timerResolution=0.001 step 0/7');

  // 1. The board over the rail.
  await readBoard(page, aim, SPEED);
  await expectStation(page, 'idle .* step 1/7');

  // 2. The kit, fitted in order: α is the block chosen (15°); both gates' leads into the timer.
  const railYaw = SPEED.frame.degrees;
  for (const name of ['block-15', 'magnet', 'ball', 'gate-a', 'gate-b', 'timer']) {
    await fit(page, aim, name, railYaw);
  }
  await expectStation(page, 'idle angle=15 gateB=0.8 ');
  const timer = pieceFor(page, piece('timer'));
  await press(page, aim, T.timer, timer, "Plug photogate A's lead into the timer's socket A");
  await press(page, aim, T.timer, timer, "Plug photogate B's lead into the timer's socket B");

  // 3. The electromagnet up to the rail's 0 mark and gate A onto its mark (each 15 mm off), gate
  // B dragged to x_B = 0.6 m.
  // Onto their marks by the whole-pixel view move worked out for 15 mm along the rail (dragAlong):
  // aimed at a mark, a pixel moves a slide millimetres and the offsets left are the run's inputs
  // (GPU ni-b4: v_A 1.041 for 1.043 m/s, gate A ~1 mm short).
  await dragAlong(page, aim, T.magnet(0.015), RAIL_AXIS, -0.015, 'Drag the Electromagnet');
  await dragAlong(page, aim, T.gateA(0.015), RAIL_AXIS, -0.015, 'Drag the Photogate A');
  // Gate B taken by its near arm (its centre is in the U's gap): the slide keeps the grab's offset
  // from the view's nearest point, so the view goes to where that offset leaves it at x_B.
  await page.waitForTimeout(300); // the 4 Hz debug text
  const here = await position(page);
  await aim.at(T.gateBArm(0.8), here);
  const grabbed = alongGateB(here, aim);
  await drag(
    page,
    aim,
    FROM_RAIL,
    T.gateBArm(0.8),
    T.gateB(XB + grabbed - 0.8),
    'Drag the Photogate B',
  );
  await expectStation(page, `configured angle=15 gateB=${XB} `);
  await shot(page, 'measuring-speed-1-assembled');

  // 4. E on the electromagnet switches it off: RUN; on its marks, no notice.
  await use(page, aim, T.magnet(0), piece('magnet'), 'Switch off the electromagnet');
  await expectStation(
    page,
    `completed .* speedA=${SPEED_A.toFixed(3)} speedB=${SPEED_B.toFixed(3)} averageSpeed=${AVERAGE.toFixed(3)}`,
  );
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['off its mark']);
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['below the rail']);

  // 5. The timer: the speeds against theory; no graphs without the motion sensor (Q1).
  await use(page, aim, T.timer, pieceFor(page, piece('timer')), 'Read the results');
  const panel = page.locator('.results-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('tr[data-result="speedA"] .measured')).toContainText(
    SPEED_A.toFixed(3),
  );
  await expect(panel.locator('tr[data-result="speedB"] .measured')).toContainText(
    SPEED_B.toFixed(3),
  );
  await expect(panel.locator('svg[data-graph]')).toHaveCount(0);
  await shot(page, 'measuring-speed-2-results');

  // 6. The ball back on the electromagnet (E on it again): RESET.
  await aim.at(T.base); // looking away closes the results
  await use(page, aim, T.magnet(0), piece('magnet'), 'Put the ball back on the electromagnet');
  await expectStation(page, 'configured angle=15 ');
  expect(errors).toEqual([]);
});
