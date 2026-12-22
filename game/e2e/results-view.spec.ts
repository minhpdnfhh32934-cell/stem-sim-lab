import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  ballBack,
  type EntityStates,
  LAUNCHER_HAND,
  LAUNCHER_ID,
  LAUNCHER_TAPE,
  launcherStates,
  loadBall,
  pullCord,
  switchOff,
  TOWER_HAND,
  TOWER_ID,
  TOWER_TIMER,
  towerStates,
  turnTape,
  turnTimer,
} from './byHand';
import { LAUNCHER, TOWER } from './station';
import {
  Aim,
  approach,
  continueFrom,
  expectDebug,
  expectStation,
  fallTime,
  freeMouse,
  labSave,
  menuContinue,
  openResults,
  projectileTheory,
  shot,
  type Vec3,
} from './support';

// Phase 6C.5 in the real app, through Continue, by hand since Phase N3 (the desks are gone): each
// station is Continued from a save of it assembled by hand (the entity states an assembly keeps:
// e2e/byHand.ts), and its results are read on its own instrument (E on the timer by the free-fall
// tower, on the tape hooked on the launcher's foot) in place of the wall monitor. "Read the
// results" with no current run (after RESET by hand: the ball put back on the electromagnet; at the
// launcher, the next ball loaded) opens the station's kept runs; with no run and no history it is
// refused with its reason, as before; after a reload the kept run is back (the run history, P2b)
// and opens again. The busiest state is made after a completed run, as the desk's was: d turned on
// the instrument (F, its range up and round: 0.01 → 0.1 → 0.001) and g changed to Mars on the lab
// tablet's Simulation tab (D6: the one by-hand way to set g; the tablet is in the bag in the save).
// The desk screens that were captured at three window sizes in that state are gone with the desks;
// what shows that state by hand is captured at the same three sizes instead: the station itself
// (the apparatus after its run) and the results panel read on the instrument, which must stay on
// screen with no sideways scroll at each size. Since Phase N11 both stations are in Kinematics, and
// the tablet is from its wall dock there (e2e/station.ts).

const NONE = 'No results yet: run the experiment first.';
/** No current run by hand (ResultsPanel): RUN is a trigger worked on a piece, named as such. */
const noCurrent = (piece: string) =>
  `No current run: work the ${piece} again, or tick a recorded run.`;
const SIZES = [
  { width: 1280, height: 720 },
  { width: 1699, height: 935 },
  { width: 430, height: 860 },
] as const;
const TOWER_STAND: Vec3 = [TOWER_HAND.stand.x, 0, TOWER_HAND.stand.z];
const LAUNCHER_STAND: Vec3 = [LAUNCHER_HAND.stand.x, 0, LAUNCHER_HAND.stand.z];
/** The cart's first ball (ball-2, the middle one, is loaded in the save and shot). */
const BALL_1 = LAUNCHER_HAND.balls[0] as Vec3;

/** Lab tablet 1, in the bag in the saves (taken from Kinematics' dock earlier, as tablet.spec's). */
const TABLET = LAUNCHER.piece('tablet-1');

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
 * connected to `station`, its Simulation tab's preset `value` chosen; closed (Esc), back in the bag.
 */
async function simulateGravity(page: Page, aim: Aim, station: string, value: number, floor: Vec3) {
  await aim.at(floor); // the mouse captured: the game reads the keys
  await page.keyboard.press('q');
  await expectDebug(page, 'Holding', TABLET);
  await aim.at(floor);
  await expect(page.locator('.hud-prompt')).toContainText('Open the tablet');
  await page.keyboard.press('e');
  const tablet = page.locator('.lab-tablet');
  await expect(tablet).toBeVisible();
  await tablet.locator(`.lab-tablet-station[data-station="${station}"]`).click();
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

/** The view at every window size, without the developer overlay; `check` run at each size. */
async function sizedShots(page: Page, name: string, check?: (width: number) => Promise<void>) {
  await page.keyboard.press('F3');
  await expect(page.locator('.debug')).toBeHidden();
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.waitForTimeout(400);
    if (check) await check(size.width);
    await page.screenshot({ path: `test-results/${name}-${size.width}x${size.height}.png` });
  }
  await page.setViewportSize(SIZES[0]);
  await page.waitForTimeout(300);
  await page.keyboard.press('F3');
  await expect(page.locator('.debug')).toBeVisible();
}

/** The results panel on screen at `width`: no sideways scroll of the page, its box inside. */
async function onScreen(page: Page, panel: Locator, width: number) {
  await expect(panel).toBeVisible();
  // The canvas follows on the window's resize event, a moment later under software WebGL.
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBeLessThanOrEqual(0);
  const box = await panel.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= width).toBe(true);
}

/** A value's reading at d = 10⁻ᵏ, from its decimal rounding (the test's own reference). */
function expectedReading(value: number, places: number): string {
  const steps = value * 10 ** places;
  expect(Math.abs((steps % 1) - 0.5)).toBeGreaterThan(1e-4); // far from half-way
  return value.toFixed(places);
}

/** Looks at the instrument: it offers to read the results, refused with `refusal` when given. */
async function lookAtReader(page: Page, aim: Aim, at: Vec3, id: string, refusal?: string) {
  await aim.at(at);
  await expectDebug(page, 'Focus', id);
  const prompt = page.locator('.hud-prompt');
  await expect(prompt).toContainText('Read the results');
  if (refusal) await expect(prompt).toContainText(refusal);
  else await expect(prompt).not.toContainText(NONE);
}

/** After RESET: the panel opens with no current run and the kept run, which reads as recorded. */
async function expectKeptRun(
  page: Page,
  aim: Aim,
  at: Vec3,
  id: string,
  piece: string,
  reading: string,
) {
  await lookAtReader(page, aim, at, id);
  const panel = await openResults(page, aim, at, id);
  await expect(panel.locator('.results-main')).toContainText(noCurrent(piece));
  const rows = panel.locator('li.results-run[data-run]');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).not.toHaveAttribute('aria-current', 'true');
  await freeMouse(page);
  await panel.getByRole('checkbox', { name: 'Select run 1' }).check();
  await expect(panel.locator('h2')).toContainText('run 1 (completed)');
  await expect(panel.locator('h2 .results-badge')).toHaveText('recorded');
  await expect(panel.locator(`table.results-reading[data-reading="${reading}"]`)).toHaveCount(1);
  return panel;
}

/** Reload, then Continue: the game saved itself on leaving the page. */
async function reloadAndContinue(page: Page, aim: Aim) {
  await page.reload();
  await menuContinue(page);
  await expectDebug(page, 'Scene', 'physics-lab');
  await expectDebug(page, 'Phase', 'playing');
  await aim.sync();
}

test('free fall: no run is refused; after RESET the kept run opens, also after a reload', async ({
  page,
}) => {
  test.setTimeout(360_000);
  // The tower assembled by hand (h 1.5 m, Earth, d 0.01 s), the motion sensor on: its graphs too.
  const save = saveWithTablet(TOWER_STAND, TOWER_HAND.timer, towerStates({ sensor: true }));
  const errors = await continueFrom(page, save);
  const aim = new Aim(page);
  await aim.sync();
  const t = fallTime(1.5, 9.81);

  // No run and no history: the timer's prompt is refused with its reason, nothing opens.
  await lookAtReader(page, aim, TOWER_HAND.timer, TOWER_TIMER, NONE);
  await page.keyboard.press('e');
  await page.waitForTimeout(500);
  await expect(page.locator('.results-panel')).toBeHidden();

  // A current run (the electromagnet switched off): the results open on it, as before.
  await switchOff(page, aim, 1.5);
  await expectStation(page, TOWER_ID, 'completed ');
  const panel = await openResults(page, aim, TOWER_HAND.timer, TOWER_TIMER);
  await expect(panel.locator('h2')).toContainText('run 1 (completed)');
  await expect(panel.locator('h2 .results-badge')).toHaveText('current');

  // The busiest state after the run: d 0.01 → 0.001 s on the timer (F twice: up and round), g
  // Earth → Mars on the tablet's Simulation tab. Looking away closes the results first.
  await aim.at(TOWER_HAND.column);
  await expect(panel).toBeHidden();
  await turnTimer(page, aim, 'g', 2);
  await simulateGravity(page, aim, TOWER_ID, 3.71, TOWER.at(-0.9, 0, 1.4)); // the floor aside
  await expectStation(page, TOWER_ID, 'completed .*gravity=3.71 resolution=0.001 ');

  // In place of the desk screen: the tower after its run, at the three window sizes …
  await approach(page, aim, TOWER_STAND[0], TOWER_STAND[2]);
  await aim.at(TOWER_HAND.column);
  await sizedShots(page, 'station-free-fall');
  // … and the results read on the timer: still run 1's, read at its own d (0.01 s, recorded when it
  // ran), not the timer's 0.001 s now; on screen at each size.
  const busy = await openResults(page, aim, TOWER_HAND.timer, TOWER_TIMER);
  await expect(busy.locator('h2')).toContainText('run 1 (completed)');
  await expect(busy.locator('h2 .results-badge')).toHaveText('current');
  await expect(busy.locator('table.results-reading[data-reading="fall-time"] td')).toHaveText([
    `${expectedReading(t, 2)} s`,
    '0.01 s',
    '0.0029 s',
    '0.005 s',
  ]);
  await sizedShots(page, 'results-free-fall', (width) => onScreen(page, busy, width));

  // RESET by hand (the ball put back on the electromagnet): no current run; "Read the results"
  // opens the kept run.
  await ballBack(page, aim, 1.5);
  await expectStation(page, TOWER_ID, 'configured ');
  await expectKeptRun(page, aim, TOWER_HAND.timer, TOWER_TIMER, 'electromagnet', 'fall-time');
  await shot(page, 'results-view-free-fall-after-reset');

  // Reload and Continue: the run history kept it, so it opens again as recorded.
  await reloadAndContinue(page, aim);
  await approach(page, aim, TOWER_STAND[0], TOWER_STAND[2]);
  await expectKeptRun(page, aim, TOWER_HAND.timer, TOWER_TIMER, 'electromagnet', 'fall-time');
  expect(errors).toEqual([]);
});

test('projectile: the station and its results after a shot, d and g changed; the kept run after the next ball, also after a reload', async ({
  page,
}) => {
  test.setTimeout(480_000);
  // The launcher with the tape on its foot and the camera at its side, ball-2 loaded (v₀ 8 m/s,
  // θ 45°, Earth, d 0.01 m).
  const save = saveWithTablet(
    LAUNCHER_STAND,
    LAUNCHER_HAND.launcher,
    launcherStates({ camera: true }),
  );
  const errors = await continueFrom(page, save);
  const aim = new Aim(page);
  await aim.sync();
  const theory = projectileTheory(8, 45, 9.81);

  // No run and no history: the tape's prompt is refused with its reason, nothing opens.
  await lookAtReader(page, aim, LAUNCHER_HAND.tape, LAUNCHER_TAPE, NONE);
  await page.keyboard.press('e');
  await page.waitForTimeout(500);
  await expect(page.locator('.results-panel')).toBeHidden();

  // A shot (the cord pulled), then d 0.01 → 0.001 m on the tape (F twice: up and round) and g
  // Earth → Mars on the tablet: the busiest state.
  await pullCord(page, aim);
  await expectStation(page, LAUNCHER_ID, 'completed ', 30_000);
  await turnTape(page, aim, 'g', 2);
  await simulateGravity(page, aim, LAUNCHER_ID, 3.71, LAUNCHER.at(1, 0, 0.9)); // the floor aside
  await expectStation(page, LAUNCHER_ID, 'completed .*gravity=3.71 resolution=0.001 ');

  // In place of the desk screen: the launcher and the landing drawn down the lane (D2), at the
  // three window sizes …
  await approach(page, aim, LAUNCHER_STAND[0], LAUNCHER_STAND[2]);
  await aim.at(LAUNCHER.at(theory.range / 2, 0.3, 0)); // down the lane, half its range
  await sizedShots(page, 'station-projectile');
  // … and the results read on the tape: the shot's, read at its own d (0.01 m), not the tape's
  // 0.001 m now; on screen at each size.
  const busy = await openResults(page, aim, LAUNCHER_HAND.tape, LAUNCHER_TAPE);
  await expect(busy.locator('h2')).toContainText('run 1 (completed)');
  await expect(busy.locator('h2 .results-badge')).toHaveText('current');
  await expect(busy.locator('table.results-reading[data-reading="range"] td')).toHaveText([
    `${expectedReading(theory.range, 2)} m`,
    '0.01 m',
    '0.0029 m',
    '0.005 m',
  ]);
  await sizedShots(page, 'results-projectile', (width) => onScreen(page, busy, width));

  // RESET by hand: the next ball from the cart loaded — the shot is done with (no current run) and
  // the tape opens the kept shot.
  await loadBall(page, aim, LAUNCHER.piece('ball-1'), BALL_1);
  await expectStation(page, LAUNCHER_ID, 'configured ');
  await approach(page, aim, LAUNCHER_STAND[0], LAUNCHER_STAND[2]);
  await expectKeptRun(page, aim, LAUNCHER_HAND.tape, LAUNCHER_TAPE, 'launcher', 'range');
  await shot(page, 'results-view-projectile-after-reset');

  // Reload and Continue: the run history kept it, so it opens again as recorded.
  await reloadAndContinue(page, aim);
  await approach(page, aim, LAUNCHER_STAND[0], LAUNCHER_STAND[2]);
  await expectKeptRun(page, aim, LAUNCHER_HAND.tape, LAUNCHER_TAPE, 'launcher', 'range');
  expect(errors).toEqual([]);
});
