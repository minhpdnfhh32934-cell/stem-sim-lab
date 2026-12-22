import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  afterFrame,
  Aim,
  approach,
  continueFrom,
  expectDebug,
  EYE_HEIGHT,
  expectStation,
  exportRun,
  fallTime,
  freeMouse,
  handsFree,
  labSave,
  openResults,
  position,
  projectileTheory,
  readCsv,
  shot,
  SPRING,
  SPRING_RUN_MS,
  TOWER,
  use,
  type Vec3,
} from './support';
import {
  AT_SPRING,
  ballBack,
  dragHeight,
  dragLauncher,
  LAUNCHER_HAND,
  LAUNCHER_TAPE,
  launcherStates,
  letGoSpring,
  loadBall,
  nextSave,
  pullCord,
  RULE_READ,
  springEnd,
  springStates,
  switchOff,
  TOWER_HAND,
  TOWER_TIMER,
  towerStates,
  turnTape,
  turnTimer,
} from './byHand';
import { LAUNCHER as PAD } from './station';

// Phase 6C.3 in the real app: run history, comparison and CSV export at two stations, reached
// by Continue (no developer jump). Two runs with different settings, both listed; one picked to
// view, both picked to compare (overlays from each run's samples, each with its own theory); a
// run exported and the downloaded file read back; then the settings changed and the first run
// opened again — its settings and theory are those it ran with. The closure tests below add
// three and four runs compared, the fifth refused, a stopped run kept out, keyboard-only ticking,
// the real Escape key, keys and focus, and narrow or short windows.
//
// Since Phase N3 every station here is worked by hand, from saves of it assembled by hand (the
// entity states an assembly keeps, byHand.ts): no desk, so these tests outlive the desks (N4–N6).
// The projectile launcher (tape on its foot, camera at its side: every reading and graph offered,
// as the desk's monitor showed them): v₀ and θ dragged on the knob and the barrel, RUN the cord
// pulled, the next run a ball from the cart loaded (that discards the finished run: RESET by
// hand), the results read on the tape, d its graduation turned. The free-fall tower (timer and
// motion sensor fitted): h dragged with the electromagnet, RUN switching it off, RESET the ball
// put back on it, the results read on the timer, d its range switch turned. g is not set at the
// apparatus (the tablet's simulation, D6): a run at another g starts from a save with it (the runs
// stay in the run history store across the reload), and the later settings that must change
// nothing are set by hand (h or v₀, and d). The spring stand, for a run long enough to STOP by
// hand: one save of its assembly a run — on its floor bay in Dynamics since N11 phase 2a
// (2026-12-14). The launcher and the tower stand in Kinematics (e2e/station.ts, byHand's
// LAUNCHER_HAND and TOWER_HAND).

const LAUNCHER = PAD.id;
const RANGE_STAND: Vec3 = [LAUNCHER_HAND.stand.x, 0, LAUNCHER_HAND.stand.z];
/**
 * Before the launcher assembled by hand — the tape on its foot, the camera at its side — a ball
 * from the cart in it (ball-2), the defaults v₀ 8 m/s, θ 45°, Earth, d 0.01 m unless given.
 */
const rangeSave = (options: { velocity?: number; angle?: number; gravity?: number } = {}) =>
  labSave(RANGE_STAND, LAUNCHER_HAND.launcher, launcherStates({ ...options, camera: true }));
const RANGE_SAVE = rangeSave();
/** The cart's other two balls (ball-2 between them), as their grab points. */
const CART_BALL_1 = { id: PAD.piece('ball-1'), at: LAUNCHER_HAND.balls[0] as Vec3 };
const CART_BALL_3 = { id: PAD.piece('ball-3'), at: LAUNCHER_HAND.balls[2] as Vec3 };
/** Reads the launcher's results: on the tape hooked on its foot, from before it. */
async function rangeResults(page: Page, aim: Aim): Promise<Locator> {
  await approach(page, aim, LAUNCHER_HAND.stand.x, LAUNCHER_HAND.stand.z);
  return openResults(page, aim, LAUNCHER_HAND.tape, LAUNCHER_TAPE);
}
/**
 * Before the free-fall tower assembled by hand (h 1.5 m, Earth, d 0.01 s), the motion sensor under
 * its head (the height and velocity graphs, as the desk's monitor drew them).
 */
const TOWER_STAND: Vec3 = [TOWER_HAND.stand.x, 0, TOWER_HAND.stand.z];
const TOWER_SAVE = labSave(TOWER_STAND, TOWER_HAND.column, towerStates({ sensor: true }));
/** Reads the tower's results: on the timer by its foot, from before it. */
async function towerResults(page: Page, aim: Aim): Promise<Locator> {
  await approach(page, aim, TOWER_HAND.stand.x, TOWER_HAND.stand.z);
  return openResults(page, aim, TOWER_HAND.timer, TOWER_TIMER);
}
/** The run ids the run history store (IndexedDB) holds now, read by the page itself. */
const keptRuns = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const open = indexedDB.open('simlab.history');
        open.onerror = () => reject(open.error ?? new Error('open failed'));
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('runs')) {
            db.close();
            resolve([]);
            return;
          }
          const keys = db.transaction('runs').objectStore('runs').getAllKeys();
          keys.onerror = () => reject(keys.error ?? new Error('read failed'));
          keys.onsuccess = () => {
            resolve(keys.result.map(String).sort());
            db.close();
          };
        };
      }),
  );
/**
 * Before the spring stand, assembled by hand (Phase N3) with `spring`, the hanger's `masses`, the
 * ζ = 0.1 vane and the rule zeroed: one save a run, the runs kept in the run history store.
 */
const springSave = (spring: string, masses: readonly string[]) =>
  labSave(
    [AT_SPRING.x, 0, AT_SPRING.z],
    RULE_READ,
    springStates({ spring, masses, vane: 'vane-01' }),
  );
const HALF_KG = ['mass-50g', 'mass-200g', 'mass-100g-1', 'mass-100g-2'];
/** A spring run ends at rest, its swing under 0.1 % of its rest extension (spring.ts). */
const SPRING_SETTLED = 1e-3;
/** The spring's rest extension Δl = m·g/k (m), written out independently of the game. */
const extension = (m: number, k: number) => (m * 9.81) / k;

test('projectile: two runs listed, compared and exported; run 1 keeps its own settings', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = await continueFrom(page, RANGE_SAVE);
  const aim = new Aim(page);
  await aim.sync();
  const launcher = LAUNCHER;
  await expectStation(page, launcher, 'configured velocity=8 angle=45 gravity=9.81');

  // Run 1: v₀ down to 6 m/s (the speed knob dragged along its scale), 45°, Earth; the cord pulled.
  await dragLauncher(page, aim, 'knob', 8, 6);
  await expectStation(page, launcher, 'configured velocity=6 angle=45 gravity=9.81');
  const first = projectileTheory(6, 45, 9.81);
  await pullCord(page, aim);
  await expectStation(page, launcher, `completed .* range=${first.range.toFixed(3)} `);

  // Run 2: θ down to 30° (the barrel dragged, run 1 finished), the next ball from the cart loaded
  // (by hand that is RESET: the finished run is done with), the cord pulled.
  await dragLauncher(page, aim, 'barrel', 45, 30);
  await expectStation(page, launcher, 'completed velocity=6 angle=30 gravity=9.81');
  await loadBall(page, aim, CART_BALL_1.id, CART_BALL_1.at);
  await expectStation(page, launcher, 'configured velocity=6 angle=30 gravity=9.81');
  const second = projectileTheory(6, 30, 9.81);
  await pullCord(page, aim);
  await expectStation(
    page,
    launcher,
    `completed velocity=6 angle=30 .* range=${second.range.toFixed(3)} `,
  );

  // The results, read on the tape: both runs listed, newest first, the current one marked.
  let panel = await rangeResults(page, aim);
  const rows = panel.locator('li.results-run[data-run]');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute('data-run', '2');
  await expect(rows.nth(0)).toHaveAttribute('aria-current', 'true');
  await expect(rows.nth(0)).toContainText('#2 · v₀ 6 m/s · θ 30 ° · g Earth');
  await expect(rows.nth(1)).toContainText('#1 · v₀ 6 m/s · θ 45 ° · g Earth');
  await expect(rows.nth(1)).toContainText(`Range ${Number(first.range.toPrecision(4))} m`);
  await expect(panel.locator('h2')).toContainText('run 2 (completed)');
  await shot(page, 'history-1-projectile-runs');

  // Run 1 alone: shown instead of the current run, as recorded.
  await freeMouse(page);
  await panel.getByRole('checkbox', { name: 'Select run 1' }).check();
  await expect(panel.locator('h2')).toContainText('run 1 (completed)');
  await expect(panel.locator('h2 .results-badge')).toHaveText('recorded');
  const range = panel.locator('tr[data-result="range"]');
  await expect(range.locator('.theory')).toHaveText(`${first.range.toFixed(3)} m`);
  await expect(range.locator('.measured')).toHaveText(`${first.range.toFixed(3)} m`);

  // Runs 1 and 2 compared: overlays from each run's samples, each with its own theory.
  await panel.getByRole('checkbox', { name: 'Select run 2' }).check();
  await expect(panel.locator('h2')).toContainText('comparing runs #1, #2');
  const trajectory = panel.locator('svg[data-compare="trajectory"]');
  await expect(trajectory.locator('polyline[data-run]')).toHaveCount(2);
  await expect(panel.locator('svg[data-compare="height-time"] polyline[data-run]')).toHaveCount(2);
  const marks = trajectory.locator('line.mark');
  expect(Number(await marks.nth(0).getAttribute('data-value'))).toBeCloseTo(first.range, 9);
  expect(Number(await marks.nth(1).getAttribute('data-value'))).toBeCloseTo(second.range, 9);
  await expect(panel.locator('.results-legend')).toContainText('#1 · θ 45 °');
  await expect(panel.locator('.results-legend')).toContainText('#2 · θ 30 °');
  const compared = panel.locator('table.results-compare tr[data-result="range"] td');
  await expect(compared.nth(0)).toContainText(`theory ${first.range.toFixed(3)} m`);
  await expect(compared.nth(1)).toContainText(`theory ${second.range.toFixed(3)} m`);
  await shot(page, 'history-2-projectile-compare');

  // Run 1 exported: the downloaded file is its recorded samples, identical each time.
  const csv = await exportRun(page, panel, 1);
  expect(csv.name).toBe('simlab-projectile-motion-run-001.csv');
  const { meta, header, rows: data } = readCsv(csv.text);
  expect(meta).toContain('# Parameter velocity (v₀) = 6 m/s');
  expect(meta).toContain('# Parameter angle (θ) = 45 °');
  expect(header).toEqual(['time_s', 'x_m', 'y_m', 'vx_m_s', 'vy_m_s', 'speed_m_s']);
  const samples = Number(
    await trajectory.locator('polyline[data-run="1"]').getAttribute('data-samples'),
  );
  expect(data).toHaveLength(samples);
  expect(data[0]?.slice(0, 3)).toEqual([0, 0, 0.59]); // launched from the muzzle
  const landing = data.at(-1) ?? [];
  expect(landing[0]).toBeCloseTo(first.time, 9);
  expect(landing[1]).toBeCloseTo(first.range, 9);
  expect(landing[2]).toBe(0);
  expect((await exportRun(page, panel, 1)).text).toBe(csv.text);

  // A new setting by hand (the knob dragged to v₀ 10 m/s: looking away from the tape closes the
  // results); run 1, opened again, is as it was run.
  await dragLauncher(page, aim, 'knob', 6, 10);
  await expect(panel).toBeHidden();
  await expectStation(page, launcher, 'completed velocity=10 angle=30 gravity=9.81');
  panel = await rangeResults(page, aim);
  await expect(panel.locator('h2')).toContainText('comparing runs #1, #2'); // still picked
  await freeMouse(page);
  await panel.getByRole('checkbox', { name: 'Select run 2' }).uncheck();
  await expect(panel.locator('h2')).toContainText('run 1 (completed)');
  const params = panel.locator('.results-params dd');
  await expect(params.nth(0)).toHaveText('6 m/s');
  await expect(params.nth(1)).toHaveText('45 °');
  await expect(params.nth(2)).toHaveText('9.81 m/s²');
  await expect(range.locator('.theory')).toHaveText(`${first.range.toFixed(3)} m`);
  await expect(range.locator('.measured')).toHaveText(`${first.range.toFixed(3)} m`);
  // The game's own words still say "dials" for the station's current settings (ResultsPanel).
  await expect(panel.locator('.results-recorded')).toContainText(
    'The dials now read v₀ 10 m/s · θ 30 ° · g Earth',
  );
  await shot(page, 'history-3-projectile-run1-later');
  expect(errors).toEqual([]);
});

test('free fall: two heights compared and exported; run 1 keeps its own theory', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = await continueFrom(page, TOWER_SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(page, TOWER, 'configured height=1.5 gravity=9.81 resolution=0.01 ');

  // Run 1 from 1.5 m, run 2 from 2 m (Earth): each from rest to the floor. RUN is switching the
  // electromagnet off; between the runs the ball is put back on it (RESET) and the electromagnet
  // dragged up the column to 2 m (h, snapped to 0.1 m).
  const t1 = fallTime(1.5, 9.81);
  const t2 = fallTime(2, 9.81);
  await switchOff(page, aim, 1.5);
  await expectStation(page, TOWER, `completed .* fall-time=${t1.toFixed(3)} `);
  await ballBack(page, aim, 1.5);
  await expectStation(page, TOWER, 'configured height=1.5 ');
  await dragHeight(page, aim, 1.5, 2);
  await expectStation(page, TOWER, 'configured height=2 gravity=9.81 resolution=0.01 ');
  await switchOff(page, aim, 2);
  await expectStation(page, TOWER, `completed height=2 .* fall-time=${t2.toFixed(3)} `);

  // Both compared (read on the timer): height and velocity overlaid; each run's own exact fall
  // time marked.
  let panel = await towerResults(page, aim);
  await expect(panel.locator('li.results-run[data-run]')).toHaveCount(2);
  await freeMouse(page);
  await panel.getByRole('checkbox', { name: 'Select run 1' }).check();
  await panel.getByRole('checkbox', { name: 'Select run 2' }).check();
  await expect(panel.locator('h2')).toContainText('comparing runs #1, #2');
  for (const graph of ['height-time', 'velocity-time']) {
    await expect(panel.locator(`svg[data-compare="${graph}"] polyline[data-run]`)).toHaveCount(2);
  }
  const marks = panel.locator('svg[data-compare="height-time"] line.mark');
  expect(Number(await marks.nth(0).getAttribute('data-value'))).toBeCloseTo(t1, 9);
  expect(Number(await marks.nth(1).getAttribute('data-value'))).toBeCloseTo(t2, 9);
  await expect(panel.locator('.results-legend')).toContainText('#1 · h 1.5 m');
  await expect(panel.locator('.results-legend')).toContainText('#2 · h 2 m');
  const times = panel.locator('table.results-compare tr[data-result="fall-time"] td');
  await expect(times.nth(0)).toContainText(`theory ${t1.toFixed(3)} s`);
  await expect(times.nth(1)).toContainText(`theory ${t2.toFixed(3)} s`);
  await shot(page, 'history-4-free-fall-compare');
  // The other tested window size: the maximized native window's 1699×935 CSS pixels.
  await page.setViewportSize({ width: 1699, height: 935 });
  await shot(page, 'history-4b-free-fall-compare-1699x935');
  await page.setViewportSize({ width: 1280, height: 720 });

  // Run 2 exported: every sample as stored, from the release at rest to the floor, the landing
  // last; identical each time.
  const csv = await exportRun(page, panel, 2);
  expect(csv.name).toBe('simlab-free-fall-run-002.csv');
  const { meta, header, rows: data } = readCsv(csv.text);
  expect(meta).toContain('# Parameter height (h) = 2 m');
  expect(header).toEqual(['time_s', 'height_m', 'velocity_m_s', 'acceleration_m_s2']);
  const samples = Number(
    await panel
      .locator('svg[data-compare="height-time"] polyline[data-run="2"]')
      .getAttribute('data-samples'),
  );
  expect(data).toHaveLength(samples);
  expect(data[0]?.slice(0, 3)).toEqual([0, 2, 0]);
  const landing = data.at(-1) ?? [];
  expect(landing[0]).toBeCloseTo(t2, 9);
  expect(landing[1]).toBe(0);
  expect((await exportRun(page, panel, 2)).text).toBe(csv.text);

  // New settings by hand: h 1 m (the electromagnet dragged down, run 2 finished: looking away from
  // the timer closes the results) and d 0.1 s (the timer's range switch turned up: F, its E reads
  // the results). Two settings changed, as before; g is not one (not set at the tower: the
  // tablet's simulation, D6), d is. Run 1, opened again, keeps its own settings and theory.
  await dragHeight(page, aim, 2, 1);
  await expect(panel).toBeHidden();
  await turnTimer(page, aim, 'g', 1);
  await expectStation(page, TOWER, 'completed height=1 gravity=9.81 resolution=0.1 ');
  panel = await towerResults(page, aim);
  await freeMouse(page);
  await panel.getByRole('checkbox', { name: 'Select run 2' }).uncheck();
  await expect(panel.locator('h2')).toContainText('run 1 (completed)');
  const params = panel.locator('.results-params dd');
  await expect(params.nth(0)).toHaveText('1.5 m');
  await expect(params.nth(1)).toHaveText('9.81 m/s²');
  await expect(params.nth(2)).toHaveText('0.01 s');
  const time = panel.locator('tr[data-result="fall-time"]');
  await expect(time.locator('.theory')).toHaveText(`${t1.toFixed(3)} s`);
  await expect(time.locator('.measured')).toHaveText(`${t1.toFixed(3)} s`);
  await expect(panel.locator('tr[data-result="impact-velocity"] .theory')).toHaveText(
    `−${Math.sqrt(2 * 9.81 * 1.5).toFixed(3)} m/s`,
  );
  await expect(panel.locator('.results-recorded')).toContainText(
    'The dials now read h 1 m · g Earth · d 0.1 s',
  );
  await shot(page, 'history-5-free-fall-run1-later');
  expect(errors).toEqual([]);
});

// ---- Phase 6C.3 closure ------------------------------------------------------------------------

/** Presses Tab until the control named `name` has the keyboard focus (no mouse). */
async function tabTo(page: Page, name: string) {
  for (let i = 0; i < 40; i++) {
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    if (focused === name) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab never reached "${name}"`);
}

const isLocked = (page: Page) => page.evaluate(() => document.pointerLockElement !== null);

const runsIn = (panel: Locator, selector: string) =>
  panel.locator(selector).evaluateAll((all) => all.map((e) => Number(e.getAttribute('data-run'))));

/**
 * The comparison shows exactly `picked`, in the order picked, everywhere (heading, legend,
 * table, every overlay), and each run's theory mark and table values are its own (`theory`): its
 * measured value shown as its theory (the projectile's range), or within `within` of it, a share of
 * it, plus the display's rounding (a spring's extension where it came to rest, SPRING_SETTLED).
 */
async function expectCompared(
  panel: Locator,
  picked: number[],
  graphs: string[],
  own: {
    graph: string;
    result: string;
    unit: string;
    theory: Record<number, number>;
    within?: number;
  },
) {
  await expect(panel.locator('h2')).toContainText(
    `comparing runs ${picked.map((n) => `#${n}`).join(', ')}`,
  );
  expect(await runsIn(panel, '.results-legend li[data-run]')).toEqual(picked);
  expect(await runsIn(panel, 'table.results-compare th[data-run]')).toEqual(picked);
  for (const graph of graphs) {
    expect(await runsIn(panel, `svg[data-compare="${graph}"] polyline[data-run]`)).toEqual(picked);
  }
  expect(await runsIn(panel, `svg[data-compare="${own.graph}"] line.mark`)).toEqual(picked);
  const marks = panel.locator(`svg[data-compare="${own.graph}"] line.mark`);
  const cells = panel.locator(`table.results-compare tr[data-result="${own.result}"] td`);
  for (const [i, n] of picked.entries()) {
    const value = own.theory[n] ?? NaN;
    expect(Number(await marks.nth(i).getAttribute('data-value'))).toBeCloseTo(value, 9);
    await expect(cells.nth(i).locator('.theory')).toHaveText(
      `theory ${value.toFixed(3)} ${own.unit}`,
    );
    const measured = cells.nth(i).locator('.measured');
    if (!own.within) {
      await expect(measured).toHaveText(`${value.toFixed(3)} ${own.unit}`);
      continue;
    }
    const text = (await measured.textContent()) ?? '';
    expect(text).toMatch(new RegExp(String.raw`^\d+\.\d{3} ${own.unit}$`));
    expect(Math.abs(parseFloat(text) - value)).toBeLessThanOrEqual(own.within * value + 0.0005);
  }
}

/** Everything the comparison draws: each line's points and samples, the marks, table, legend. */
const drawn = (panel: Locator) =>
  panel.evaluate((root) => ({
    lines: [...root.querySelectorAll('svg[data-compare] polyline')].map((l) => [
      l.closest('svg')?.getAttribute('data-compare'),
      l.getAttribute('data-run'),
      l.getAttribute('data-samples'),
      l.getAttribute('points'),
    ]),
    marks: [...root.querySelectorAll('svg[data-compare] line.mark')].map((m) => [
      m.getAttribute('data-run'),
      m.getAttribute('data-value'),
    ]),
    table: root.querySelector('table.results-compare')?.textContent,
    legend: root.querySelector('.results-legend')?.textContent,
  }));

test('projectile: three and four runs compared, a fifth refused, one dropped; later settings change nothing', async ({
  page,
}) => {
  test.setTimeout(600_000); // five runs worked by hand, three balls fetched from the cart
  const errors = await continueFrom(page, RANGE_SAVE);
  const aim = new Aim(page);
  await aim.sync();
  const launcher = LAUNCHER;
  const range: Record<number, number> = {};
  /** Run `n` at (v₀, θ, g): the launcher loaded and set so, its cord pulled, to the landing. */
  const fire = async (n: number, v: number, angle: number, g: number) => {
    await expectStation(page, launcher, `configured velocity=${v} angle=${angle} gravity=${g} `);
    const expected = projectileTheory(v, angle, g).range;
    range[n] = expected;
    await pullCord(page, aim);
    await expectStation(page, launcher, `completed .* range=${expected.toFixed(3)} `);
  };
  // Five runs, a setting changed before each new one: (v₀, θ, g). By hand the next ball loaded
  // after a finished run is its RESET; a landed ball stays where it landed, so each run takes
  // another ball from the cart.
  await fire(1, 8, 45, 9.81); // ball-2, loaded in the save
  await dragLauncher(page, aim, 'barrel', 45, 30);
  await loadBall(page, aim, CART_BALL_1.id, CART_BALL_1.at);
  await fire(2, 8, 30, 9.81);
  await dragLauncher(page, aim, 'knob', 8, 6);
  await loadBall(page, aim, CART_BALL_3.id, CART_BALL_3.at);
  await fire(3, 6, 30, 9.81);
  // Mars' g is not set at the launcher (the tablet's simulation, D6): run 4 starts from a save of
  // the launcher as it stands, at g 3.71 (ball-2 in it, the cart full again). Runs 1–3 are in the
  // run history store first, and are listed after the reload.
  await expect.poll(() => keptRuns(page)).toEqual([1, 2, 3].map((n) => `${launcher}#${n}`).sort());
  await nextSave(page, rangeSave({ velocity: 6, angle: 30, gravity: 3.71 }));
  await aim.sync();
  await fire(4, 6, 30, 3.71);
  await dragLauncher(page, aim, 'barrel', 30, 60);
  await loadBall(page, aim, CART_BALL_1.id, CART_BALL_1.at);
  await fire(5, 6, 60, 3.71);
  const own = { graph: 'trajectory', result: 'range', unit: 'm', theory: range };
  const graphs = ['trajectory', 'height-time'];
  let panel = await rangeResults(page, aim);
  await expect(panel.locator('li.results-run[data-run]')).toHaveCount(5);

  // Three runs ticked with the keyboard alone (Tab to a box, Space), the mouse still captured.
  for (const n of [3, 2, 1]) {
    await tabTo(page, `Select run ${n}`);
    await page.keyboard.press('Space');
    await expect(panel.getByRole('checkbox', { name: `Select run ${n}` })).toBeChecked();
  }
  expect(await isLocked(page)).toBe(true);
  await expectCompared(panel, [3, 2, 1], graphs, own);
  await expect(panel.locator('.results-legend')).toContainText('#3 · v₀ 6 m/s · θ 30 °');
  // A box keeps the focus, yet game keys reach the game: F3 (the screenshot hides the overlay)
  // and S (a step back).
  await shot(page, 'closure-1-projectile-3-runs');
  const at = await position(page);
  await page.keyboard.down('s');
  await expect
    .poll(async () => Math.hypot(...(await position(page)).map((c, k) => c - (at[k] ?? 0))))
    .toBeGreaterThan(0.1);
  await page.keyboard.up('s');
  // Stopped before walking back: the 4 Hz debug text read while still moving put the player within
  // reach of the stand while it went on 0.5 m further (GPU ni-R1-11: the tape out of reach).
  let last = await position(page);
  await expect
    .poll(async () => {
      await page.waitForTimeout(300);
      const now = await position(page);
      const moved = Math.hypot(...now.map((c, k) => c - (last[k] ?? 0)));
      last = now;
      return moved;
    })
    .toBeLessThan(0.005);
  panel = await rangeResults(page, aim);
  await expectCompared(panel, [3, 2, 1], graphs, own);

  // A fourth with the mouse; then at most four: run 4's box is disabled, a click changes nothing.
  await freeMouse(page);
  await panel.getByRole('checkbox', { name: 'Select run 5' }).check();
  await expectCompared(panel, [3, 2, 1, 5], graphs, own);
  const fifth = panel.getByRole('checkbox', { name: 'Select run 4' });
  await expect(fifth).toBeDisabled();
  await expect(fifth).toHaveAttribute('title', 'Compare at most 4 runs.');
  await expect(fifth).toHaveCSS('opacity', '0.35'); // visibly unavailable, not just inert
  await fifth.click({ force: true });
  await expect(fifth).not.toBeChecked();
  await expectCompared(panel, [3, 2, 1, 5], graphs, own);
  await shot(page, 'closure-2-projectile-4-runs');
  await page.setViewportSize({ width: 1699, height: 935 });
  await shot(page, 'closure-2b-projectile-4-runs-1699x935');
  await page.setViewportSize({ width: 1280, height: 720 });

  // One dropped: the others stay, in their order, each with its own data; run 4 is free again.
  await panel.getByRole('checkbox', { name: 'Select run 2' }).uncheck();
  await expectCompared(panel, [3, 1, 5], graphs, own);
  await expect(fifth).toBeEnabled();
  const kept = await drawn(panel);

  // Later settings by hand — v₀ 10 m/s (the knob dragged: looking away from the tape closes the
  // results) and d 0.1 m (the tape's graduation turned up: F, its E reads the results) — two
  // settings changed, as before; g is not one (not set at the launcher, D6), d is: the same lines,
  // samples, marks, table (every run's own d in it) and legend.
  await dragLauncher(page, aim, 'knob', 6, 10);
  await expect(panel).toBeHidden();
  await turnTape(page, aim, 'g', 1);
  await expectStation(
    page,
    launcher,
    'completed velocity=10 angle=60 gravity=3.71 resolution=0.1 ',
  );
  panel = await rangeResults(page, aim);
  await expectCompared(panel, [3, 1, 5], graphs, own);
  expect(await drawn(panel)).toEqual(kept);
  expect(errors).toEqual([]);
});

test('spring: three and four runs on both overlays, a stopped run kept out; usable from 1280 down to 430 px', async ({
  page,
}) => {
  test.setTimeout(600_000); // four runs of 8–12 s of game time, each to rest, at a few frames a second
  // Four runs let go 0.1 m below rest at ζ 0.1: (m, k), within the spring's elastic limit and
  // never slack (HookeStation.test); each from a save of the stand assembled so.
  const plan: [[number, number], string, readonly string[]][] = [
    [[0.5, 20], 'k20', HALF_KG],
    [[1, 20], 'k20', [...HALF_KG, 'mass-500g']],
    [[0.3, 20], 'k20', ['mass-50g', 'mass-200g']],
    [[1, 50], 'k50', [...HALF_KG, 'mass-500g']],
  ];
  const errors = await continueFrom(page, springSave(plan[0]![1], plan[0]![2]));
  const aim = new Aim(page);
  const rest: Record<number, number> = {};
  for (const [i, [[m, k], spring, masses]] of plan.entries()) {
    if (i > 0) await nextSave(page, springSave(spring, masses));
    await aim.sync();
    await expectStation(page, SPRING, `configured mass=${m} stiffness=${k} `);
    rest[i + 1] = extension(m, k);
    await letGoSpring(page, aim, m, k, 0.1);
    await expectStation(page, SPRING, `completed mass=${m} stiffness=${k} `, SPRING_RUN_MS);
  }
  // A fifth run (1 kg on 50 N/m again) caught mid-swing (STOP): kept, marked and exportable, never
  // viewed or compared. Aim 30 mm below the hanger's top edge (on its bare stem, clear of the
  // masses, as letGoSpring does) and retry E while it oscillates past the crosshair until caught.
  const end = springEnd(rest[4]!);
  const stem: Vec3 = [end[0], end[1] - 0.03, end[2]];
  await use(page, aim, stem, `${SPRING}-hanger`, 'Steady the');
  await letGoSpring(page, aim, 1, 50, 0.1);
  await handsFree(page);
  await aim.at(stem);
  await expect(async () => {
    await expect(page.locator('.hud-prompt')).toContainText('Catch the', { timeout: 2_000 });
    await page.keyboard.press('e');
    await afterFrame(page);
    await expect(page.locator('.debug-text')).toContainText(
      new RegExp(`Station:\\s+${SPRING} stopped .* t=\\d`),
      { timeout: 1_000 },
    );
  }).toPass({ timeout: 15_000 });
  // Each run's own rest extension marked; the one it came to rest at, within SPRING_SETTLED.
  const own = {
    graph: 'force-extension',
    result: 'extension',
    unit: 'm',
    theory: rest,
    within: SPRING_SETTLED,
  };
  const graphs = ['force-extension', 'displacement-time'];
  let panel = await openResults(page, aim, RULE_READ, `${SPRING}-rule`);
  await freeMouse(page);
  const stopped = panel.locator('li.results-run[data-run="5"]');
  await expect(stopped).toHaveAttribute('data-status', 'stopped');
  await expect(stopped.locator('.results-badge')).toHaveText(['current', 'stopped']);
  const box5 = panel.getByRole('checkbox', { name: 'Select run 5' });
  await expect(box5).toBeDisabled();
  await expect(box5).toHaveAttribute(
    'title',
    'Only completed runs can be viewed and compared; export it as CSV.',
  );
  const partial = await exportRun(page, panel, 5);
  expect(partial.name).toBe('simlab-hookes-law-run-005.csv');
  const { meta: partialMeta, rows: partialRows } = readCsv(partial.text);
  expect(partialMeta.some((l) => l.startsWith('# Status: stopped at '))).toBe(true);
  expect(partialMeta).toContain('# Results: none (the run did not complete)');
  expect(partialRows.length).toBeGreaterThan(10);
  for (const n of [1, 2, 3]) await panel.getByRole('checkbox', { name: `Select run ${n}` }).check();
  await expectCompared(panel, [1, 2, 3], graphs, own);
  await expect(panel.locator('.results-legend')).toContainText('#3 · m 0.3 kg');
  await shot(page, 'closure-3-spring-3-runs');
  await panel.getByRole('checkbox', { name: 'Select run 4' }).check();
  await expectCompared(panel, [1, 2, 3, 4], graphs, own);
  await expect(panel.locator('.results-legend')).toContainText('#4 · m 1 kg · k 50 N/m');
  await shot(page, 'closure-4-spring-4-runs');

  // Narrow and short windows: the panel stays inside the window and nothing is lost: every
  // run's box and CSV button, the table's last cell and the last graph can be scrolled to, and
  // the mouse still ticks runs there.
  for (const [width, height] of [
    [720, 720],
    [600, 720],
    [430, 860],
    [1280, 480],
  ] as const) {
    const size = `${width}×${height}`;
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(width);
    const box = await panel.boundingBox();
    expect(box, size).not.toBeNull();
    expect(box!.x, size).toBeGreaterThanOrEqual(0);
    expect(box!.y, size).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width, size).toBeLessThanOrEqual(width);
    expect(box!.y + box!.height, size).toBeLessThanOrEqual(height);
    await expect(page.locator('.hud-objective')).toBeHidden();
    // The hint telling how to get the mouse back stays whole (it wraps when narrow).
    const hint = await page.locator('.hud-hint').boundingBox();
    expect(hint!.x, size).toBeGreaterThanOrEqual(0);
    expect(hint!.x + hint!.width, size).toBeLessThanOrEqual(width);
    for (const n of [1, 2, 3, 4]) {
      for (const control of [
        panel.getByRole('checkbox', { name: `Select run ${n}` }),
        panel.getByRole('button', { name: `Export run ${n} as CSV` }),
      ]) {
        await control.scrollIntoViewIfNeeded();
        await expect(control, size).toBeInViewport();
      }
    }
    for (const part of [
      panel.locator('table.results-compare tr').last().locator('td').last(),
      panel.locator('svg[data-compare="displacement-time"]'),
    ]) {
      await part.scrollIntoViewIfNeeded();
      await expect(part, size).toBeInViewport();
    }
    const four = panel.getByRole('checkbox', { name: 'Select run 4' });
    await four.uncheck();
    await four.check();
    await expectCompared(panel, [1, 2, 3, 4], graphs, own);
    await shot(page, `closure-5-spring-4-runs-${width}x${height}`);
  }
  await page.setViewportSize({ width: 1280, height: 720 });

  // One dropped; a later setting (the rule turned to its 5 mm edge) changes nothing drawn or
  // tabulated.
  await panel.getByRole('checkbox', { name: 'Select run 2' }).uncheck();
  await expectCompared(panel, [1, 3, 4], graphs, own);
  const kept = await drawn(panel);
  // Looking away closes the panel (it stays open while its instrument is aimed at); back at the rule.
  await aim.at([RULE_READ[0] - 1.5, EYE_HEIGHT, RULE_READ[2] + 3]);
  await expect(panel).toBeHidden();
  await aim.at(RULE_READ);
  await expectDebug(page, 'Focus', `${SPRING}-rule`);
  await page.keyboard.press('g'); // turn the rule up: d 1 mm → 5 mm
  await expectStation(page, SPRING, 'stopped mass=1 stiffness=50 resolution=0.005 ');
  panel = await openResults(page, aim, RULE_READ, `${SPRING}-rule`);
  await expectCompared(panel, [1, 3, 4], graphs, own);
  expect(await drawn(panel)).toEqual(kept);
  expect(errors).toEqual([]);
});

test('keys: Escape pauses the game, a click on the view resumes it, a select keeps its keys', async ({
  page,
}) => {
  // Before the free-fall tower assembled by hand (no desk since Phase N3): only a place to stand.
  const errors = await continueFrom(page, TOWER_SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await aim.to(aim.yaw + 0.2, aim.pitch); // a click on the view captures the mouse
  await expect.poll(() => isLocked(page)).toBe(true);
  await expect(page.locator('.hud-hint')).toBeHidden();

  // The real Escape key, through Playwright: the page gets it and pauses the game — the pause menu
  // opens, the mouse is let go, nothing moves. (A player's Esc lets the mouse go first, which
  // pauses too — the browser's own job, not done by headless Edge for automated keys.)
  const still = await position(page);
  await page.keyboard.press('Escape');
  await expectDebug(page, 'Phase', 'playing · paused');
  await expect(page.locator('.pause-panel')).toBeVisible();
  await expect.poll(() => isLocked(page)).toBe(false);
  expect(await position(page)).toEqual(still);

  // A click on the scene beside the dialog resumes play and captures the mouse again.
  await page.locator('.viewport').click({ position: { x: 24, y: 360 } });
  await expect.poll(() => isLocked(page)).toBe(true);
  await expect(page.locator('.pause')).toBeHidden();
  // Looking around works.
  const yaw = aim.yaw;
  await aim.to(yaw + 0.5, aim.pitch);
  await expect.poll(() => isLocked(page)).toBe(true);
  await expect(page.locator('.debug-text')).not.toContainText('· paused');
  await expect(page.locator('.pause')).toBeHidden();
  await expect(page.locator('.hud-hint')).toBeHidden();
  await aim.sync();
  expect(aim.yaw).toBeCloseTo(yaw + 0.5, 1);

  // A field that keeps its keys (the developer panel's scene list): W and the arrows do not
  // move the player; the arrow changes the field. (A focused checkbox does not keep them: see
  // the projectile test above.)
  const scenes = page.getByLabel('Scene to load');
  const choice = await scenes.inputValue();
  await scenes.focus();
  const before = await position(page);
  await page.keyboard.down('w');
  await page.waitForTimeout(400); // held long enough to walk 0.6 m if it reached the game
  await page.keyboard.up('w');
  await page.keyboard.press('ArrowDown');
  await expect(scenes).not.toHaveValue(choice);
  await page.waitForTimeout(300); // the debug position refreshes 4 times a second
  expect(await position(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test('menu at 430 px: it fits the window, and its character row opens the character page', async ({
  page,
}) => {
  // The game's own menu background, as in menu.spec: the live one's wallpaper, drawn behind the
  // menu on SwiftShader, slowed the character room's building (a person a frame) past 5 s.
  await page.addInitScript(() => localStorage.setItem('simlab.settings.menuBackground', 'default'));
  await page.setViewportSize({ width: 430, height: 860 });
  await page.goto('/');
  const menu = page.locator('.menu-panel');
  await expect(menu).toBeVisible();
  const box = await menu.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(430);
  const row = page.getByRole('button', { name: /Choose your character/ });
  const rowBox = await row.boundingBox();
  expect(rowBox!.x + rowBox!.width).toBeLessThanOrEqual(430);
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.char-page[data-ready="true"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.char-name')).toHaveText('Tuấn');
  await page.keyboard.press('Escape');
  await expect(page.locator('.char-page')).toBeHidden();
  await page.screenshot({ path: 'test-results/closure-6-menu-430x860.png' });
});
