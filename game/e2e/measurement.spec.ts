import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  ballBack,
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
import {
  Aim,
  approach,
  continueFrom,
  expectDebug,
  expectStation,
  exportRun,
  fallTime,
  freeMouse,
  labSave,
  menuContinue,
  openResults,
  projectileTheory,
  readCsv,
  shot,
  type Vec3,
} from './support';
import { LAUNCHER } from './station';

// Phase 6C.4 in the real app, reached by Continue, by hand since Phase N3 (the desks are gone): at
// each station, Continued from a save of it assembled by hand (the entity states an assembly keeps:
// e2e/byHand.ts), the instrument's resolution d is turned on the instrument itself, a run read at
// d = 0.1, the same run again at d = 0.001 — the projectile's range by the tape hooked on the
// launcher's foot (the camera at its side films the flight: its samples, graphs and CSV), a fall
// time by the timer by the free-fall tower (the motion sensor under its head logs the fall). F on
// the instrument turns its range up through d's presets and round (0.01 → 0.1 → 0.001); E on it
// reads the results. RUN is the launcher's cord pulled (E on it) / the electromagnet switched off;
// the launcher's next run starts with the next ball from the cart loaded (no RESET by hand), the
// tower's with the ball put back on the electromagnet. The results panel shows each run's reading,
// d, u = d/√12 and d/2 with what they leave out; the records keep their own d; a comparison shows
// each run's own reading and u; the CSVs carry the same samples with each run's own measurement
// lines; a reload and Continue bring the instrument's setting back and the runs (the run history,
// P2b), and a new run is numbered after them. Since Phase N11 both stations are in Kinematics: the
// launcher on its launch pad, the tower on its floor bay (e2e/station.ts, byHand's LAUNCHER_HAND and
// TOWER_HAND).

/** Before the launcher, facing it: the tape on its foot, the camera at its side, ball-2 loaded. */
const RANGE_SAVE = labSave(
  [LAUNCHER_HAND.stand.x, 0, LAUNCHER_HAND.stand.z],
  LAUNCHER_HAND.launcher,
  launcherStates({ camera: true }),
);
/** The cart's first and last balls (ball-2, the middle one, is loaded in the save and shot first). */
const [BALL_1, , BALL_3] = LAUNCHER_HAND.balls as [Vec3, Vec3, Vec3];
/** Before the free-fall tower assembled by hand (h 1.5 m, Earth, d 0.01 s), the motion sensor on. */
const TOWER_SAVE = labSave(
  [TOWER_HAND.stand.x, 0, TOWER_HAND.stand.z],
  TOWER_HAND.timer,
  towerStates({ sensor: true }),
);

/** A value's reading at d = 10⁻ᵏ, from its decimal rounding (the test's own reference). */
function expectedReading(value: number, places: number): string {
  // Far from half-way, so the run's value (equal to the theory within 1e-9) rounds the same way.
  const steps = value * 10 ** places;
  expect(Math.abs((steps % 1) - 0.5)).toBeGreaterThan(1e-4);
  return value.toFixed(places);
}

/** The reading table of a result: reading, d, u and d/2 as shown. */
async function expectReading(panel: Locator, result: string, shown: string[]) {
  const table = panel.locator(`table.results-reading[data-reading="${result}"]`);
  await expect(table).toHaveCount(1);
  await expect(table.locator('td')).toHaveText(shown);
  await expect(table.locator('th')).toHaveText([
    'Reading',
    'Resolution d',
    'Standard uncertainty u = d/√12',
    'Largest rounding error d/2',
  ]);
}

/** Reload, then Continue: the game saved itself on leaving the page. */
async function reloadAndContinue(page: Page, aim: Aim) {
  await page.reload();
  await menuContinue(page);
  await expectDebug(page, 'Scene', 'physics-lab');
  await expectDebug(page, 'Phase', 'playing');
  await aim.sync();
}

/**
 * The instrument's prompt says what each key does — E reads the results, F turns its range up
 * (the by-hand form of the desk dial saying what it sets) — then F `times` (byHand turnTape /
 * turnTimer: approach, aim, 'Turn the' checked, each press read in its own frame).
 */
async function turnUp(page: Page, aim: Aim, which: 'tape' | 'timer', times: number) {
  const stand = which === 'tape' ? LAUNCHER_HAND.stand : TOWER_HAND.stand;
  await approach(page, aim, stand.x, stand.z);
  await aimAtBox(page, aim, which === 'tape' ? LAUNCHER_TAPE : TOWER_TIMER, 'turn-up', {
    ...(which === 'tape' && { slide: 0 }),
  });
  await expectDebug(page, 'Focus', which === 'tape' ? LAUNCHER_TAPE : TOWER_TIMER);
  await expect(page.locator('.hud-prompt')).toContainText(/Read the results.*Turn the .+ up/);
  if (which === 'tape') await turnTape(page, aim, 'g', times);
  else await turnTimer(page, aim, 'g', times);
}

test('projectile: the range read by a tape at 0.1 m and 0.001 m; one flight, two readings', async ({
  page,
}) => {
  test.setTimeout(600_000); // two trips to the cart and back at a few frames a second
  const errors = await continueFrom(page, RANGE_SAVE);
  const aim = new Aim(page);
  await aim.sync();
  const launcher = LAUNCHER_ID;
  const theory = projectileTheory(8, 45, 9.81);
  const fine = expectedReading(theory.range, 3);
  const coarse = expectedReading(theory.range, 1);
  await expectStation(
    page,
    launcher,
    'configured velocity=8 angle=45 gravity=9.81 resolution=0.01 ',
    30_000,
  );

  // Run 1 with the tape at 0.1 m (F: 0.01 → 0.1); its prompt says what each key does. The cord
  // pulled: RUN.
  await turnUp(page, aim, 'tape', 1);
  await expectStation(
    page,
    launcher,
    'configured velocity=8 angle=45 gravity=9.81 resolution=0.1 ',
  );
  await pullCord(page, aim);
  await expectStation(page, launcher, `completed .* range=${theory.range.toFixed(3)} `, 30_000);

  // Run 2: the same shot with the tape at 0.001 m (F once more: 0.1 → 0.001, the range switch goes
  // round). By hand no RESET button: the next ball from the cart loaded is the next run's (the
  // last run kept in the history, no current run), then the cord pulled: RUN.
  await turnUp(page, aim, 'tape', 1);
  await expectStation(
    page,
    launcher,
    'completed velocity=8 angle=45 gravity=9.81 resolution=0.001 ',
  );
  await loadBall(page, aim, LAUNCHER.piece('ball-1'), BALL_1);
  await expectStation(
    page,
    launcher,
    'configured velocity=8 angle=45 gravity=9.81 resolution=0.001 ',
  );
  await pullCord(page, aim);
  await expectStation(
    page,
    launcher,
    `completed .*resolution=0.001 .* range=${theory.range.toFixed(3)} `,
    30_000,
  );

  // The current run: theory, simulated (unrounded to 3 decimals), then the tape's reading. The
  // tape is read where it hangs, on the launcher's foot (E on it), in place of the wall monitor.
  const panel = await openResults(page, aim, LAUNCHER_HAND.tape, LAUNCHER_TAPE);
  await expect(panel.locator('h2')).toContainText('run 2 (completed)');
  await expect(
    panel.locator('table.results-table').first().locator('tr').first().locator('th'),
  ).toHaveText(['', 'Theory', 'Simulated', 'Difference']);
  const range = panel.locator('tr[data-result="range"]');
  await expect(range.locator('.measured')).toHaveText(`${theory.range.toFixed(3)} m`);
  await expect(panel.locator('.results-main h3')).toHaveText('Range R, read with: Tape measure');
  await expectReading(panel, 'range', [`${fine} m`, '0.001 m', '0.00029 m', '0.0005 m']);
  const note = panel.locator('.results-main .results-note').first();
  for (const words of [
    'rounded to the nearest multiple of d (half-way values away from zero)',
    'the simulated value itself is kept unrounded',
    'equally likely anywhere within ±d/2',
    'It is not the total uncertainty of a real measurement',
    'judging where the ball landed',
    "the simulation's own step error",
  ]) {
    await expect(note).toContainText(words);
  }
  await shot(page, 'measurement-1-projectile-run-2');

  // Run 1 alone: its own d and reading, while the tape reads 0.001 m.
  await freeMouse(page);
  await panel.getByRole('checkbox', { name: 'Select run 1' }).check();
  await expect(panel.locator('h2')).toContainText('run 1 (completed)');
  await expect(panel.locator('.results-params dd').nth(3)).toHaveText('0.1 m');
  await expect(range.locator('.measured')).toHaveText(`${theory.range.toFixed(3)} m`);
  await expectReading(panel, 'range', [`${coarse} m`, '0.1 m', '0.029 m', '0.05 m']);
  await expect(panel.locator('.results-recorded')).toContainText('d 0.001 m');
  await shot(page, 'measurement-2-projectile-run-1');

  // Both compared: each run's own d, reading and u; one and the same trajectory.
  await panel.getByRole('checkbox', { name: 'Select run 2' }).check();
  await expect(panel.locator('h2')).toContainText('comparing runs #1, #2');
  const table = panel.locator('table.results-compare');
  await expect(table.locator('tr[data-parameter="resolution"] td')).toHaveText([
    '0.1 m',
    '0.001 m',
  ]);
  const readings = table.locator('tr[data-reading="range"] td');
  await expect(readings.locator('.reading')).toHaveText([`${coarse} m`, `${fine} m`]);
  await expect(readings.locator('.uncertainty')).toHaveText(['u 0.029 m', 'u 0.00029 m']);
  await expect(panel.locator('.results-legend')).toContainText('#1 · d 0.1 m');
  await expect(panel.locator('.results-legend')).toContainText('#2 · d 0.001 m');
  const trajectory = panel.locator('svg[data-compare="trajectory"]');
  const points = (run: number) =>
    trajectory.locator(`polyline[data-run="${run}"]`).getAttribute('points');
  expect(await points(2)).toBe(await points(1));
  await shot(page, 'measurement-3-projectile-compare');
  await page.setViewportSize({ width: 1699, height: 935 });
  await shot(page, 'measurement-3b-projectile-compare-1699x935');
  await page.setViewportSize({ width: 1280, height: 720 });

  // The CSVs: identical samples and landing; each run's own resolution, reading and u.
  const one = await exportRun(page, panel, 1);
  const two = await exportRun(page, panel, 2);
  expect([one.name, two.name]).toEqual([
    'simlab-projectile-motion-run-001.csv',
    'simlab-projectile-motion-run-002.csv',
  ]);
  const a = readCsv(one.text);
  const b = readCsv(two.text);
  expect(b.header).toEqual(['time_s', 'x_m', 'y_m', 'vx_m_s', 'vy_m_s', 'speed_m_s']);
  expect(b.header).toEqual(a.header);
  expect(b.rows).toEqual(a.rows);
  expect(a.rows.at(-1)?.[0]).toBeCloseTo(theory.time, 9);
  expect(a.rows.at(-1)?.[1]).toBeCloseTo(theory.range, 9);
  const result = (meta: string[]) => meta.find((l) => l.startsWith('# Result range '));
  expect(result(b.meta)).toBe(result(a.meta)); // one simulated range, unrounded
  expect(a.meta).toContain('# Parameter resolution (d) = 0.1 m');
  expect(b.meta).toContain('# Parameter resolution (d) = 0.001 m');
  expect(a.meta).toContain(
    `# Measurement range (Range R) by Tape measure: reading = ${coarse} m at resolution d = 0.1 m`,
  );
  expect(a.meta).toContain(
    `# Measurement range: standard uncertainty u = d/√12 = ${0.1 / Math.sqrt(12)} m; ` +
      'bound d/2 = 0.05 m',
  );
  expect(b.meta).toContain(
    `# Measurement range (Range R) by Tape measure: reading = ${fine} m at resolution d = 0.001 m`,
  );
  expect(b.meta).toContain(
    `# Measurement range: standard uncertainty u = d/√12 = ${0.001 / Math.sqrt(12)} m; ` +
      'bound d/2 = 0.0005 m',
  );
  expect((await exportRun(page, panel, 1)).text).toBe(one.text);

  // Reload and Continue: the tape's setting was saved (nothing loaded: ball-1 flew), and the runs
  // were kept (the run history): a new shot with the cart's last ball is #3, listed first, above
  // the two from before.
  await reloadAndContinue(page, aim);
  await expectStation(
    page,
    launcher,
    'idle velocity=8 angle=45 gravity=9.81 resolution=0.001 ',
    30_000,
  );
  await loadBall(page, aim, LAUNCHER.piece('ball-3'), BALL_3);
  await expectStation(
    page,
    launcher,
    'configured velocity=8 angle=45 gravity=9.81 resolution=0.001 ',
  );
  await pullCord(page, aim);
  await expectStation(page, launcher, `completed .* range=${theory.range.toFixed(3)} `, 30_000);
  const again = await openResults(page, aim, LAUNCHER_HAND.tape, LAUNCHER_TAPE);
  const rows = again.locator('li.results-run[data-run]');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('#3 · v₀ 8 m/s · θ 45 ° · g Earth · d 0.001 m');
  await expect(rows.nth(1)).toContainText('#2 · v₀ 8 m/s · θ 45 ° · g Earth · d 0.001 m');
  await expect(rows.nth(2)).toContainText('#1 · v₀ 8 m/s · θ 45 ° · g Earth · d 0.1 m');
  await expectReading(again, 'range', [`${fine} m`, '0.001 m', '0.00029 m', '0.0005 m']);
  expect(errors).toEqual([]);
});

test('free fall: the fall time read by a timer at 0.1 s and 0.001 s; one drop, two readings', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = await continueFrom(page, TOWER_SAVE);
  const aim = new Aim(page);
  await aim.sync();
  const t = fallTime(1.5, 9.81);
  const v = Math.sqrt(2 * 9.81 * 1.5);
  const fine = expectedReading(t, 3);
  const coarse = expectedReading(t, 1);
  await expectStation(page, TOWER_ID, 'configured height=1.5 gravity=9.81 resolution=0.01 ');

  // Run 1 with the timer at 0.1 s (F: 0.01 → 0.1), the electromagnet switched off: RUN.
  await turnUp(page, aim, 'timer', 1);
  await expectStation(page, TOWER_ID, 'configured height=1.5 gravity=9.81 resolution=0.1 ');
  await switchOff(page, aim, 1.5);
  await expectStation(page, TOWER_ID, `completed .* fall-time=${t.toFixed(3)} `);

  // Run 2 at 0.001 s (F once more: the range switch goes round): the same drop (h 1.5 m, Earth),
  // the ball put back on the electromagnet (RESET by hand) and let go again.
  await turnUp(page, aim, 'timer', 1);
  await expectStation(page, TOWER_ID, 'completed height=1.5 gravity=9.81 resolution=0.001 ');
  await ballBack(page, aim, 1.5);
  await expectStation(page, TOWER_ID, 'configured height=1.5 gravity=9.81 resolution=0.001 ');
  await switchOff(page, aim, 1.5);
  await expectStation(page, TOWER_ID, `completed .*resolution=0.001 .* fall-time=${t.toFixed(3)} `);

  // The current run: theory and simulated for both results, one timer reading of the fall time.
  // The timer is read where it stands, by the tower's foot (E on it), in place of the wall monitor.
  const panel = await openResults(page, aim, TOWER_HAND.timer, TOWER_TIMER);
  await expect(panel.locator('h2')).toContainText('run 2 (completed)');
  const time = panel.locator('tr[data-result="fall-time"]');
  const impact = panel.locator('tr[data-result="impact-velocity"]');
  await expect(time.locator('.theory')).toHaveText(`${t.toFixed(3)} s`);
  await expect(time.locator('.measured')).toHaveText(`${t.toFixed(3)} s`);
  await expect(impact.locator('.theory')).toHaveText(`−${v.toFixed(3)} m/s`);
  await expect(impact.locator('.measured')).toHaveText(`−${v.toFixed(3)} m/s`);
  await expect(panel.locator('table.results-reading')).toHaveCount(1);
  await expect(panel.locator('.results-main h3')).toHaveText(
    'Fall time t, read with: Timer (light gates)',
  );
  await expectReading(panel, 'fall-time', [`${fine} s`, '0.001 s', '0.00029 s', '0.0005 s']);
  await expect(panel.locator('.results-main .results-note').first()).toContainText(
    "a person's reaction time with a stopwatch",
  );
  await shot(page, 'measurement-4-free-fall-run-2');

  // Run 1 alone, then both compared: each run's own d, reading and u; the same drop.
  await freeMouse(page);
  await panel.getByRole('checkbox', { name: 'Select run 1' }).check();
  await expect(panel.locator('h2')).toContainText('run 1 (completed)');
  await expect(panel.locator('.results-params dd').nth(2)).toHaveText('0.1 s');
  await expectReading(panel, 'fall-time', [`${coarse} s`, '0.1 s', '0.029 s', '0.05 s']);
  await expect(panel.locator('.results-recorded')).toContainText('d 0.001 s');
  await panel.getByRole('checkbox', { name: 'Select run 2' }).check();
  await expect(panel.locator('h2')).toContainText('comparing runs #1, #2');
  const table = panel.locator('table.results-compare');
  await expect(table.locator('tr[data-parameter="resolution"] td')).toHaveText([
    '0.1 s',
    '0.001 s',
  ]);
  const readings = table.locator('tr[data-reading="fall-time"] td');
  await expect(readings.locator('.reading')).toHaveText([`${coarse} s`, `${fine} s`]);
  await expect(readings.locator('.uncertainty')).toHaveText(['u 0.029 s', 'u 0.00029 s']);
  await expect(panel.locator('.results-legend')).toContainText('#1 · d 0.1 s');
  await expect(panel.locator('.results-legend')).toContainText('#2 · d 0.001 s');
  const height = panel.locator('svg[data-compare="height-time"]');
  const points = (run: number) =>
    height.locator(`polyline[data-run="${run}"]`).getAttribute('points');
  expect(await points(2)).toBe(await points(1));
  const marks = height.locator('line.mark');
  expect(await marks.nth(1).getAttribute('data-value')).toBe(
    await marks.nth(0).getAttribute('data-value'),
  );
  await shot(page, 'measurement-5-free-fall-compare');
  await page.setViewportSize({ width: 1699, height: 935 });
  await shot(page, 'measurement-5b-free-fall-compare-1699x935');
  await page.setViewportSize({ width: 1280, height: 720 });

  // The CSVs: identical samples and fall time; each run's own resolution, reading and u.
  const one = await exportRun(page, panel, 1);
  const two = await exportRun(page, panel, 2);
  expect([one.name, two.name]).toEqual([
    'simlab-free-fall-run-001.csv',
    'simlab-free-fall-run-002.csv',
  ]);
  const a = readCsv(one.text);
  const b = readCsv(two.text);
  expect(b.header).toEqual(['time_s', 'height_m', 'velocity_m_s', 'acceleration_m_s2']);
  expect(b.header).toEqual(a.header);
  expect(b.rows).toEqual(a.rows);
  expect(a.rows.at(-1)?.[0]).toBeCloseTo(t, 9);
  expect(a.rows.at(-1)?.[1]).toBe(0);
  const result = (meta: string[]) => meta.find((l) => l.startsWith('# Result fall-time '));
  expect(result(b.meta)).toBe(result(a.meta)); // one simulated fall time, unrounded
  expect(a.meta).toContain('# Parameter resolution (d) = 0.1 s');
  expect(b.meta).toContain('# Parameter resolution (d) = 0.001 s');
  expect(a.meta).toContain(
    `# Measurement fall-time (Fall time t) by Timer (light gates): reading = ${coarse} s ` +
      'at resolution d = 0.1 s',
  );
  expect(a.meta).toContain(
    `# Measurement fall-time: standard uncertainty u = d/√12 = ${0.1 / Math.sqrt(12)} s; ` +
      'bound d/2 = 0.05 s',
  );
  expect(b.meta).toContain(
    `# Measurement fall-time (Fall time t) by Timer (light gates): reading = ${fine} s ` +
      'at resolution d = 0.001 s',
  );
  expect(b.meta).toContain(
    `# Measurement fall-time: standard uncertainty u = d/√12 = ${0.001 / Math.sqrt(12)} s; ` +
      'bound d/2 = 0.0005 s',
  );
  expect((await exportRun(page, panel, 1)).text).toBe(one.text);

  // Reload and Continue: the timer's setting was saved and the runs were kept — a new run (the
  // electromagnet switched off again) is #3, listed first, above the two from before.
  await reloadAndContinue(page, aim);
  await expectStation(page, TOWER_ID, 'configured height=1.5 gravity=9.81 resolution=0.001 ');
  await switchOff(page, aim, 1.5);
  await expectStation(page, TOWER_ID, `completed .* fall-time=${t.toFixed(3)} `);
  const again = await openResults(page, aim, TOWER_HAND.timer, TOWER_TIMER);
  const rows = again.locator('li.results-run[data-run]');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('#3 · h 1.5 m · g Earth · d 0.001 s');
  await expect(rows.nth(1)).toContainText('#2 · h 1.5 m · g Earth · d 0.001 s');
  await expect(rows.nth(2)).toContainText('#1 · h 1.5 m · g Earth · d 0.1 s');
  await expectReading(again, 'fall-time', [`${fine} s`, '0.001 s', '0.00029 s', '0.0005 s']);
  expect(errors).toEqual([]);
});
