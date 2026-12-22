import { expect, type Page, test } from '@playwright/test';
import {
  dragLauncher,
  type EntityStates,
  LAUNCHER_HAND,
  LAUNCHER_ID,
  LAUNCHER_TAPE,
  launcherStates,
  loadBall,
  pullCord,
} from './byHand';
import { GALLERY, HUB_DOOR, KINEMATICS, LAUNCHER, walkTo } from './station';
import {
  Aim,
  approach,
  continueFrom,
  doorsClosed,
  expectDebug,
  labSave,
  openResults,
  PROJECTILE_TARGETS as T,
  projectileTheory as theory,
  shot,
  use,
  type Vec3,
  walkThrough,
  walkToDoor,
} from './support';

// Phase 6B in the real app, by hand since Phase N3 (the launcher's desk is gone): the
// projectile-motion station in the Physics Lab's hall (Phase N1), played with keyboard and mouse.
// Continued from a save of the launcher assembled by hand (the tape hooked on its foot, the video
// camera at its side: the entity states an assembly keeps, e2e/byHand.ts; lab tablet 1 in the
// bag) — no developer scene jump. Read the board; take a ball from the cart and load the launcher;
// set v₀ by dragging its speed knob (left button held), g on the tablet's Simulation tab (D6: the
// one by-hand way to set g), θ stays 45°; pull the cord (RUN), watch the flight, see the landing
// drawn (D2), read theory against measurement and the camera's graphs on the tape (E on it);
// drag the barrel to θ = 30° — the cord is not offered again on a finished run — load the next
// ball (RESET by hand: the last run is done with), pull again: a shorter range; the next ball
// loaded once more discards that run too. There is no STOP by hand at the launcher (nothing
// catches a ball in flight): a run stopped by hand and kept is covered at the spring stand, its
// hanger caught mid-swing (history.spec, "a stopped run kept out"), and the launcher's own stopped
// run, by leaving the scene mid-flight, by StationSystem.test ("leaving the scene stops a run but
// keeps its data"). Then leave through the hub door and come back: the configuration is still
// there. Since Phase N11 the launcher is on its launch pad in Kinematics, firing down its lane
// (e2e/station.ts); the way out to the hub door is through Kinematics' sliding door.

const station = (page: Page) => page.locator('.debug-text');
/** In Kinematics beside the lane, west of it, where the launcher's station is the nearest. */
const AT_LANE = LAUNCHER.floor(2.5, -2);
const STAND: Vec3 = [LAUNCHER_HAND.stand.x, 0, LAUNCHER_HAND.stand.z];
/** The cart's first and last balls (ball-2, the middle one, is the first loaded). */
const [BALL_1, , BALL_3] = LAUNCHER_HAND.balls as [Vec3, Vec3, Vec3];
/** Lab tablet 1, in the bag in the save (taken from Kinematics' dock earlier, as tablet.spec's). */
const TABLET = LAUNCHER.piece('tablet-1');

async function expectStation(page: Page, pattern: string) {
  await expectDebug(page, 'Station', `${LAUNCHER_ID} ${pattern}`, 30_000);
}

/** A save of a player at `stand` looking at `look`, the station's states, tablet 1 in the bag. */
function saveWithTablet(stand: Vec3, look: Vec3, states: EntityStates) {
  const save = labSave(stand, look, { ...states, [TABLET]: { 'stock.out': true } });
  const stacks = [{ slot: 0, item: 'lab-tablet', placements: [TABLET] }];
  return {
    ...save,
    player: { ...save.player, inventory: { stacks, selected: 0 } },
  };
}

/**
 * g set on the lab tablet (D6): out of the bag (Q), opened (E, aimed at the floor `floor`),
 * connected to the launcher, its Simulation tab's preset `value` chosen; closed (Esc), back in the
 * bag.
 */
async function simulateGravity(page: Page, aim: Aim, value: number, floor: Vec3) {
  await aim.at(floor); // the mouse captured: the game reads the keys
  await page.keyboard.press('q');
  await expectDebug(page, 'Holding', TABLET);
  await aim.at(floor);
  await expect(page.locator('.hud-prompt')).toContainText('Open the tablet');
  await page.keyboard.press('e');
  const tablet = page.locator('.lab-tablet');
  await expect(tablet).toBeVisible();
  await tablet.locator(`.lab-tablet-station[data-station="${LAUNCHER_ID}"]`).click();
  await tablet.getByRole('tab', { name: /^Simulation$/ }).click();
  const choice = tablet.locator(`.lab-tablet-choice[data-value="${value}"]`);
  await choice.click();
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(tablet).toBeHidden();
  await aim.at(floor); // the mouse captured again
  await page.keyboard.press('q');
  await expectDebug(page, 'Holding', '—');
}

test('projectile motion: set up, run, read the results, change, reset, run again, stop', async ({
  page,
}) => {
  // Three trips to the cart, two door waits and few frames a second in SwiftShader.
  test.setTimeout(900_000);
  // The launcher with the tape and the camera fitted, nothing loaded, its settings the defaults.
  const save = saveWithTablet(
    [AT_LANE.x, 0, AT_LANE.z],
    LAUNCHER.at(8, 1.4, 0),
    launcherStates({ camera: true, loaded: null }),
  );
  const errors = await continueFrom(page, save);
  const aim = new Aim(page);
  await aim.sync();

  // Beside the lane, the launcher's station is the one the HUD and debug panel follow: the nearest
  // one in the player's room.
  await expectDebug(page, 'Room', KINEMATICS);
  await expectStation(page, 'idle velocity=8 angle=45 gravity=9.81 resolution=0.01 step 0/5');
  await expect(page.locator('.hud-objective')).toContainText('Projectile motion');
  await aim.at(LAUNCHER.at(15, 1.2, 0)); // down the lane
  await page.waitForTimeout(600);
  await shot(page, 'experiment-1-lab-overview');

  // 1. Read the instructions.
  await approach(page, aim, LAUNCHER.boardStand.x, LAUNCHER.boardStand.z);
  await use(page, aim, LAUNCHER.board, LAUNCHER.boardId, 'Inspect');
  await expect(page.locator('.hud-toast').last()).toContainText('Projectile motion — instructions');
  await expectStation(page, 'idle .* step 1/5');

  // 2. A ball from the cart (Grab), into the launcher (E while holding it, looking at the launcher).
  await loadBall(page, aim);
  await expectDebug(page, 'Holding', '—');
  await expectStation(page, 'configured .* step 2/5');

  // 3. Set up by hand: v₀ 8 → 5 m/s, the speed knob dragged along its scale; g Earth → Moon on the
  // tablet's Simulation tab; θ stays 45°.
  await approach(page, aim, STAND[0], STAND[2]);
  await aim.at(LAUNCHER_HAND.muzzle); // the loaded launcher from the side: barrel at θ = 45°
  await page.waitForTimeout(400);
  await shot(page, 'experiment-2-setup');
  await dragLauncher(page, aim, 'knob', 8, 5);
  await expectStation(page, 'configured velocity=5 angle=45 gravity=9.81 resolution=0.01 step 3/5');
  await simulateGravity(page, aim, 1.62, LAUNCHER.at(1, 0, 0.9)); // the floor aside
  await expectStation(page, 'configured velocity=5 angle=45 gravity=1.62 resolution=0.01 step 3/5');

  // 4. The cord pulled: RUN, and watch the flight down the lane (≈ 4.5 s on the Moon).
  const first = theory(5, 45, 1.62);
  await pullCord(page, aim);
  await expectStation(page, 'running');
  await aim.at(LAUNCHER.at(8, 2.4, 0)); // down the lane, up in the air
  await expectStation(page, String.raw`running .* t=(1|2|3)\.`);
  await shot(page, 'experiment-3-running');
  await expectStation(page, `completed .* range=${first.range.toFixed(3)} .*step 4/5`);
  await expect(page.locator('.hud-toast').last()).toContainText(
    `Projectile motion — Flight time: ${Number(first.time.toPrecision(4))} s`,
  );
  await shot(page, 'experiment-4-landed');

  // 5. In place of the wall monitor's trajectory: the landing drawn on the floor from the launcher's
  // foot (D2), with its distance; then the full results on the tape (E on it).
  await approach(page, aim, STAND[0], STAND[2]);
  await aim.at(LAUNCHER.at(first.range, 0, 0)); // where it landed
  await expectStation(page, String.raw`completed .* landed=\d+\.\d{3}`);
  await page.waitForTimeout(400);
  await shot(page, 'experiment-5-landing');
  const panel = await openResults(page, aim, LAUNCHER_HAND.tape, LAUNCHER_TAPE);
  await expect(panel.locator('h2')).toContainText('Projectile motion');
  await expect(panel.locator('h2')).toContainText('(completed)');
  const rangeRow = panel.locator('tr[data-result="range"]');
  await expect(panel.locator('h2')).toContainText('run 1');
  await expect(rangeRow.locator('.theory')).toHaveText(`${first.range.toFixed(3)} m`);
  await expect(rangeRow.locator('.measured')).toHaveText(`${first.range.toFixed(3)} m`);
  await expect(rangeRow.locator('.error')).toHaveText(/^(0\.00 %|< 0\.01 %)$/);
  // The camera films the flight: its three graphs (a reading needs its instrument, Q1).
  const graphs = panel.locator('svg[data-graph]');
  await expect(graphs).toHaveCount(3);
  const samples = Number(await graphs.first().getAttribute('data-samples'));
  expect(samples).toBeGreaterThan(400); // 100 per second for ≈ 4.5 s
  await expect(panel.locator('svg[data-graph="height-time"]')).toContainText('t (s)');
  await expect(panel.locator('svg[data-graph="trajectory"]')).toContainText('x (m)');
  await expect(panel.locator('svg[data-graph="trajectory"]')).toContainText('y (m)');
  await expect(panel.locator('svg[data-graph="velocity-time"] polyline')).toHaveCount(3);
  await expectStation(page, 'completed .* step 5/5');
  await shot(page, 'experiment-6-results');

  // 6. θ to 30°: the barrel dragged down (looking away closes the results). A finished run is not
  // fired again — by hand the cord is not offered until the next ball is in (the desk's "Press
  // RESET before the next run"); E is not pressed here, as it would pick the empty launcher up.
  // The next ball loaded is RESET by hand; the cord pulled again: a shorter range.
  await dragLauncher(page, aim, 'barrel', 45, 30);
  await expect(panel).toBeHidden();
  await expectStation(page, 'completed velocity=5 angle=30 gravity=1.62');
  await aim.at(LAUNCHER_HAND.launcher);
  await expectDebug(page, 'Focus', LAUNCHER_ID);
  await page.waitForTimeout(300); // the prompt follows the focus in the same frame; the 4 Hz panel
  await expect(page.locator('.hud-prompt')).not.toContainText('Pull the cord');
  await loadBall(page, aim, LAUNCHER.piece('ball-1'), BALL_1);
  await expectStation(page, 'configured velocity=5 angle=30');
  const second = theory(5, 30, 1.62);
  await pullCord(page, aim);
  await expectStation(page, `completed .* range=${second.range.toFixed(3)}`);
  expect(second.range).not.toBeCloseTo(first.range, 1);

  // 7. STOP has no by-hand form at the launcher (see the header: covered at the spring stand and in
  // StationSystem.test). RESET by hand discards the run: the next ball loaded, no current run —
  // its results and its landing go (the history keeps the run).
  await loadBall(page, aim, LAUNCHER.piece('ball-3'), BALL_3);
  await expectStation(page, 'configured velocity=5 angle=30 gravity=1.62 resolution=0.01 step 5/5');
  await expect(station(page)).not.toContainText('range=');
  await expect(station(page)).not.toContainText('landed=');

  // 8. Leave through the hub door and come back: the configuration is still there. Out of
  // Kinematics through its sliding door, along the gallery to before the hub door.
  await walkTo(page, aim, GALLERY, { x: HUB_DOOR.at[0] + 1.65, z: 0.3 });
  await aim.at(HUB_DOOR.at);
  await expectDebug(page, 'Focus', HUB_DOOR.id);
  // Through the door into the hub and away from it, until it has closed and the lab is gone.
  await walkThrough(page, {
    label: 'Back to SIMLAB Hub',
    to: 'simlab-hub',
    done: (p) => p[0] < 10.5, // 2.45 m past the hub's east door
  });
  await doorsClosed(page, 'simlab-hub');
  // Back the same way.
  await walkToDoor(page, aim, T.hubDoorPhysics, 'simlab-hub/door-physics');
  await walkThrough(page, {
    label: 'Enter Physics Lab',
    to: 'physics-lab',
    done: (p) => p[0] > -2.6,
  });
  await doorsClosed(page, 'physics-lab');
  // To the launcher again, whose station the debug panel follows there (in the gallery no station
  // is in the room).
  await aim.sync();
  await walkTo(page, aim, KINEMATICS, AT_LANE);
  await expectDebug(page, 'Room', KINEMATICS);
  await expectStation(page, 'configured velocity=5 angle=30 gravity=1.62');
  expect(errors).toEqual([]);
  await expect(station(page)).not.toContainText('[failed]');
});
