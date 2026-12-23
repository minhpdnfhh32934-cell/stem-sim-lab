import { expect, type Page, test } from '@playwright/test';
import {
  Aim,
  approach,
  continueFrom,
  expectDebug,
  expectStation,
  exportRun,
  freeMouse,
  labSave,
  openResults,
  projectileTheory,
  use,
  type Vec3,
  menuNewGame,
  menuContinue,
} from './support';
import {
  dragLauncher,
  LAUNCHER_HAND,
  LAUNCHER_TAPE,
  launcherStates,
  loadBall,
  pullCord,
} from './byHand';
import { LAUNCHER as PAD } from './station';

// Phase P2b in the real app: ended runs are kept in the browser's run history (IndexedDB, its
// own database, apart from the save in localStorage). Two projectile runs survive a reload and
// Continue — listed once each, compared with their own theory, exported to the same CSV — a new
// run is numbered after them, and New game keeps them. With the history store failing, the run
// is reported as not kept and the completion is still saved. Since Phase N3 the launcher is worked
// by hand, from a save of it assembled by hand (byHand.ts: no desk, so this outlives the desks,
// N4–N6): the tape on its foot and the camera at its side (every reading and graph offered, as the
// desk's monitor showed them), a ball from the cart in it; θ dragged on the barrel, RUN the cord
// pulled, the next run a ball from the cart loaded (that discards the finished run: RESET by
// hand), the results read on the tape. Since Phase N11 the launcher is on its launch pad in
// Kinematics (e2e/station.ts).

const LAUNCHER = PAD.id;
/** Before the launcher assembled by hand, ball-2 in it, v₀ 8 m/s, θ 45°, Earth, d 0.01 m. */
const RANGE_SAVE = labSave(
  [LAUNCHER_HAND.stand.x, 0, LAUNCHER_HAND.stand.z],
  LAUNCHER_HAND.launcher,
  launcherStates({ camera: true }),
);
/** The cart's other two balls (ball-2 between them), as their grab points. */
const CART_BALL_1 = { id: PAD.piece('ball-1'), at: LAUNCHER_HAND.balls[0] as Vec3 };
const CART_BALL_3 = { id: PAD.piece('ball-3'), at: LAUNCHER_HAND.balls[2] as Vec3 };

/** Reads the launcher's results: on the tape hooked on its foot, from before it. */
async function rangeResults(page: Page, aim: Aim) {
  await approach(page, aim, LAUNCHER_HAND.stand.x, LAUNCHER_HAND.stand.z);
  return openResults(page, aim, LAUNCHER_HAND.tape, LAUNCHER_TAPE);
}

/** What the run history database holds now, read by the page itself (not the game's memory). */
const storedRuns = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ version: number; stores: string[]; keyPath: unknown; ids: string[] }>(
        (resolve, reject) => {
          const open = indexedDB.open('simlab.history');
          open.onerror = () => reject(open.error ?? new Error('open failed'));
          open.onsuccess = () => {
            const db = open.result;
            const runs = db.transaction('runs').objectStore('runs');
            const keys = runs.getAllKeys();
            keys.onerror = () => reject(keys.error ?? new Error('read failed'));
            keys.onsuccess = () => {
              resolve({
                version: db.version,
                stores: [...db.objectStoreNames],
                keyPath: runs.keyPath,
                ids: keys.result.map(String).sort(),
              });
              db.close();
            };
          };
        },
      ),
  );
const ids = (...n: number[]) => n.map((i) => `${LAUNCHER}#${i}`).sort();
const savedText = (page: Page) => page.evaluate(() => localStorage.getItem('simlab.save.slot-1'));

async function reloadAndContinue(page: Page, aim: Aim) {
  await page.reload();
  await menuContinue(page);
  await expectDebug(page, 'Scene', 'physics-lab');
  await expectDebug(page, 'Phase', 'playing');
  await aim.sync();
}

test('two runs survive a reload: listed once, compared, exported the same; numbering goes on', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = await continueFrom(page, RANGE_SAVE);
  const aim = new Aim(page);
  await aim.sync();
  const first = projectileTheory(8, 45, 9.81);
  const second = projectileTheory(8, 30, 9.81);

  // Run 1 at 45° (the cord pulled); run 2 at 30°: the barrel dragged down, the next ball from the
  // cart loaded (by hand that is RESET: the finished run is done with), the cord pulled.
  await expectStation(page, LAUNCHER, 'configured velocity=8 angle=45 gravity=9.81 ');
  await pullCord(page, aim);
  await expectStation(page, LAUNCHER, `completed .* range=${first.range.toFixed(3)} `);
  await dragLauncher(page, aim, 'barrel', 45, 30);
  await loadBall(page, aim, CART_BALL_1.id, CART_BALL_1.at);
  await expectStation(page, LAUNCHER, 'configured velocity=8 angle=30 ');
  await pullCord(page, aim);
  await expectStation(page, LAUNCHER, `completed .*angle=30 .* range=${second.range.toFixed(3)} `);

  // In the history database (its own, version 1, one store keyed by run id), not in the save.
  await expect.poll(async () => (await storedRuns(page)).ids).toEqual(ids(1, 2));
  expect(await storedRuns(page)).toMatchObject({ version: 1, stores: ['runs'], keyPath: 'runId' });
  let panel = await rangeResults(page, aim);
  await freeMouse(page);
  await panel.getByRole('checkbox', { name: 'Select run 1' }).check();
  const csv = await exportRun(page, panel, 1);

  // Reload and Continue: both back, once each, newest first, neither current.
  await reloadAndContinue(page, aim);
  const save = (await savedText(page)) ?? '';
  expect(save).not.toContain('sampleTimes');
  // The save stays small, no run data in it: under 300 characters a station's or piece's states
  // and 150 an object's pose (the bases set where they stood before N7: 33 poses), as
  // StationHistory.test bounds it; one run alone would take thousands.
  const world = (JSON.parse(save) as { world: { entityStates: object; objects: object } }).world;
  const bound =
    800 + 300 * Object.keys(world.entityStates).length + 150 * Object.keys(world.objects).length;
  expect(save.length).toBeLessThan(bound);
  panel = await rangeResults(page, aim);
  const rows = panel.locator('li.results-run[data-run]');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('#2 · v₀ 8 m/s · θ 30 ° · g Earth');
  await expect(rows.nth(1)).toContainText('#1 · v₀ 8 m/s · θ 45 ° · g Earth');
  await expect(rows.nth(0)).not.toHaveAttribute('aria-current', 'true');
  expect((await storedRuns(page)).ids).toEqual(ids(1, 2)); // loading wrote nothing back

  // Compared after the reload: each with its own measured range and theory.
  await freeMouse(page);
  await panel.getByRole('checkbox', { name: 'Select run 1' }).check();
  await panel.getByRole('checkbox', { name: 'Select run 2' }).check();
  await expect(panel.locator('h2')).toContainText('comparing runs #1, #2');
  const marks = panel.locator('svg[data-compare="trajectory"] line.mark');
  expect(Number(await marks.nth(0).getAttribute('data-value'))).toBeCloseTo(first.range, 9);
  expect(Number(await marks.nth(1).getAttribute('data-value'))).toBeCloseTo(second.range, 9);
  const compared = panel.locator('table.results-compare tr[data-result="range"] td');
  await expect(compared.nth(0)).toContainText(`theory ${first.range.toFixed(3)} m`);
  await expect(compared.nth(1)).toContainText(`theory ${second.range.toFixed(3)} m`);

  // The CSV of run 1 after the reload is the file it gave before, byte for byte.
  const again = await exportRun(page, panel, 1);
  expect(again.name).toBe(csv.name);
  expect(again.text).toBe(csv.text);

  // A new run is #3: no id is reused, nothing is duplicated. The third ball from the cart (ball-1
  // and ball-2 lie where they landed): walking to the cart closes the results.
  await approach(page, aim, LAUNCHER_HAND.atCart.x, LAUNCHER_HAND.atCart.z);
  await expect(panel).toBeHidden();
  await use(page, aim, CART_BALL_3.at, CART_BALL_3.id, 'Grab');
  await expectDebug(page, 'Holding', CART_BALL_3.id);
  await approach(page, aim, LAUNCHER_HAND.atLoad.x, LAUNCHER_HAND.atLoad.z);
  await use(page, aim, LAUNCHER_HAND.launcher, LAUNCHER, 'Load into the launcher');
  await expectDebug(page, 'Holding', '—');
  await expectStation(page, LAUNCHER, 'configured velocity=8 angle=30 ');
  await pullCord(page, aim);
  await expectStation(page, LAUNCHER, 'completed ');
  await expect.poll(async () => (await storedRuns(page)).ids).toEqual(ids(1, 2, 3));

  // New game: a new playthrough, the run history stays (it belongs to the browser).
  await page.keyboard.press('Escape');
  await expectDebug(page, 'Phase', 'playing · paused');
  await page.getByRole('button', { name: 'Back to the main menu' }).click();
  await expectDebug(page, 'Phase', 'menu');
  await menuNewGame(page);
  await expectDebug(page, 'Phase', 'playing');
  expect((await storedRuns(page)).ids).toEqual(ids(1, 2, 3));
  expect(errors).toEqual([]);
});

test('with the history store failing, the run is reported as not kept and the completion is saved', async ({
  page,
}) => {
  test.setTimeout(240_000);
  // Every write to the run history fails as a full disk would; localStorage works.
  await page.addInitScript(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
  });
  const errors = await continueFrom(page, RANGE_SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await pullCord(page, aim);
  await expectStation(page, LAUNCHER, 'completed ');
  await expect(page.locator('.hud-toast.error').last()).toContainText(
    'The run history could not be kept (The quota has been exceeded.)',
  );
  // The progression save does not depend on it: completed, in storage, before any reload.
  await expect
    .poll(async () => {
      const save = JSON.parse((await savedText(page)) ?? '{}') as {
        progression?: { completedExperiments: string[] };
      };
      return save.progression?.completedExperiments;
    })
    .toEqual(['projectile-motion']);

  await reloadAndContinue(page, aim);
  await expectDebug(page, 'Completed', 'projectile-motion');
  // The run was not kept, and is not shown as if it had been: the tape (the launcher's results,
  // where its desk's monitor read them) refuses to read with the reason.
  await approach(page, aim, LAUNCHER_HAND.stand.x, LAUNCHER_HAND.stand.z);
  await aim.at(LAUNCHER_HAND.tape);
  await expectDebug(page, 'Focus', LAUNCHER_TAPE);
  await expect(page.locator('.hud-prompt')).toContainText(
    'No results yet: run the experiment first.',
  );
  expect(errors).toEqual([]);
});
