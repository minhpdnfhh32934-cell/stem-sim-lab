import { expect, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  drag,
  fit,
  type HandStation,
  onApparatus,
  squareHeld,
  take,
  turn,
  pieceFor,
  wingHand,
} from './byHand';
import { COLLISION as CO } from './station';
import {
  afterFrame,
  Aim,
  continueFrom,
  expectDebug,
  handsFree,
  labSave,
  menuContinue,
  openResults,
  use,
  type Vec3,
} from './support';

/** The track's heading (°): square to its bench. */
const TRACK_YAW = CO.frame.degrees;
/** Phase N8d: the pieces fitted in detail, squared to the track before they go on. */
const SQUARED = new Set(['glider-a', 'glider-b', 'gate-1', 'gate-2']);

// The collision air track by hand (Phase N3), since N11 phase 2b (2026-12-15) at work on its own
// bench in the Energy & Momentum room with its parts on shelf CO beside it, in the real app:
// Continue from a save in front of its board (no developer jump), read it; then each piece fetched
// from shelf CO (CO2: the levelling foot, the launcher's spring, gliders B and A, a 0.1 kg pair;
// CO3: the spring bumper; CO1: light gates 1 and 2, the timer), carried to the track and fitted (E
// aimed at its beam); the foot turned until the track is level; the launcher's notch turned to
// u_A = 0.4 m/s; glider A taken hold of against the launcher and let go (RUN): it hits glider B at
// rest; the timer read: momentum and velocities written out here; reload: the assembly comes back.
// Written blind (NOT RUN in phase 2b: the lead's e2e lane runs it): the points come from the
// station's frame (e2e/station.ts) and the unit test that works the same steps
// (CollisionsStation.test.ts).

const TRACK = {
  position: CO.apparatus.position,
  rotationY: CO.apparatus.rotationY,
  item: 'air-track',
};
const piece = (name: string) => CO.piece(`collision-${name}`);
// The beam's top towards the far buffer, clear of the pieces at rest.
const STATION: HandStation = wingHand(CO, onApparatus(TRACK, [0.7, 0.06, 0]));
const FROM: Vec3 = [STATION.stand.x, 0, STATION.stand.z];
const BOARD: Vec3 = CO.board;
const FOOT = onApparatus(TRACK, [-0.63, -0.04, 0.085]);
// Glider A's skirt on the player's side, under its slotted mass pair: the pair (0.12 m across) sits on
// top and, fitted any way round, may lie along the glider over its middle (GPU 2026-12-04: aimed at
// the top's middle, E offered to take the pair off).
const GLIDER_A = onApparatus(TRACK, [-0.6, 0.085, 0.045]);
const TIMER = onApparatus(TRACK, [-0.1, 0, 0.1]);

// Written out here: m_A = 0.3 kg (0.2 + a pair), m_B = 0.3 kg, u_A = 0.4 m/s, spring bumpers e = 0.9.
const [MA, MB, U, E] = [0.3, 0.3, 0.4, 0.9];
const VA = ((MA - E * MB) * U) / (MA + MB);
const VB = ((1 + E) * MA * U) / (MA + MB);
const P = MA * U;
const KEPT = (100 * (MA * VA * VA + MB * VB * VB)) / (MA * U * U);

/** A player before the collision track's board (the track at work on its bench below it). */
const SAVE = labSave([CO.boardStand.x, 0, CO.boardStand.z], BOARD);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expect(page.locator('.debug-text')).toContainText(
    new RegExp(`Station:\\s+${CO.id} ${pattern}`),
    { timeout },
  );
}

test('collisions by hand: fetch and fit, level, the launcher’s notch, let glider A go, read the timer, reload', async ({
  page,
}) => {
  test.setTimeout(2_700_000); // nine walks to the shelf and back at SwiftShader's few frames a second
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  // The save's view exactly, not the panel's whole degrees (sync).
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  await expectStation(
    page,
    'idle massA=0.3 speed=0.3 restitution=1 timerResolution=0.001 step 0/8',
  );

  // 1. The board over the track.
  await use(page, aim, BOARD, CO.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/8');

  // 2. The pieces, fitted in order: m_A = 0.3 kg with a pair, the spring bumpers (e = 0.9).
  for (const name of [
    'foot',
    'launcher',
    'glider-b',
    'glider-a',
    'bumper-spring',
    'glider-mass-1',
    'gate-1',
    'gate-2',
    'timer',
  ]) {
    if (SQUARED.has(name)) {
      // Phase N8d (written blind, NOT RUN): a glider or gate fitted in detail is squared to the
      // track (either way along it, never across) before E, and re-aimed after the wheel.
      const id = await take(page, aim, STATION, piece(name));
      await squareHeld(page, id, TRACK_YAW, true);
      await aim.at(STATION.fitAt);
      await page.keyboard.press('e');
      await afterFrame(page);
      await expectDebug(page, 'Holding', '—');
      await handsFree(page); // fitted with both hands: they come back first
    } else {
      await fit(page, aim, STATION, piece(name));
    }
  }
  // Phase N8d (NOT RUN): the timer's two leads plugged in (E at it twice: its finishing actions
  // come ahead of reading it).
  await aim.at(TIMER);
  await page.keyboard.press('e');
  await afterFrame(page);
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, 'configured massA=0.3 speed=0.3 restitution=0.9 .* step 2/8');

  // 3. The levelling foot turned down to level; the launcher's notch up to 0.4 m/s.
  await turn(page, aim, FOOT, pieceFor(page, piece('foot')), 'g', 4);
  await expectStation(page, 'configured .* step 4/8');
  await aimAtBox(page, aim, piece('launcher'), 'turn-up', { stationHint: STATION.fitAt });
  await expectDebug(page, 'Focus', pieceFor(page, piece('launcher')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, 'configured massA=0.3 speed=0.4 restitution=0.9 .* step 5/8');

  // 4. Glider A taken hold of against the launcher and let go: RUN, no notice.
  await drag(page, aim, FROM, GLIDER_A, null, 'Drag the Glider A');
  await expectStation(page, '(running|completed)');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not level']);
  await expectStation(
    page,
    `completed .*momentumBefore=${P.toFixed(3)} momentumAfter=${P.toFixed(3)} kineticPercent=${KEPT.toFixed(3)} velocityA=${VA.toFixed(3)} velocityB=${VB.toFixed(3)} .* step 6/8`,
    60_000,
  );

  // 5. The timer: p and p′ equal, the kinetic energy kept below 100 %.
  const panel = await openResults(page, aim, TIMER, pieceFor(page, piece('timer')));
  const result = (id: string) => panel.locator(`tr[data-result="${id}"]`);
  await expect(result('momentumAfter').locator('.measured')).toContainText(P.toFixed(3));
  await expect(result('kineticPercent').locator('.measured')).toContainText('Inelastic');
  await expect(panel.locator('svg[data-graph]')).toHaveCount(0); // no motion sensor fitted
  await expectStation(page, 'completed .* step 7/8');
  expect(errors).toEqual([]);

  // 6. Reload and Continue: the pieces come back fitted, the settings as left, no run.
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured massA=0.3 speed=0.4 restitution=0.9 ');
  expect(errors).toEqual([]);
});
