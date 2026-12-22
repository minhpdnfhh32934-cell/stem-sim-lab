import { expect, type Page, test } from '@playwright/test';
import { circuitBench } from './circuitByHand';
import { continueInto, sceneSave } from './saves';
import { POWER, WING_SCENE } from './station';
import { Aim, expectDebug, menuContinue } from './support';

// Phase P2 in the real app: a run that ends by itself is saved as completed when it ends — the save
// in storage says so before any reload — and the catalog and Continue still say so after one; a
// stopped run, or one left running for the main menu, is never completed. Since Phase N11 at the
// electrical-power bench in Electricity (the spring stand it used is parked with the old hall; the
// photogate rail suggested in its place runs under a second, with no stop by hand): each test
// Continues from a save of a player at the bench and assembles it by hand from its shelf EP (the
// baseboard, the supply and its leads, the switch, the meters, R1 = 10 Ω and R2 = 20 Ω in series).
// RUN is switch K closed; the run ends by itself after its 3 s; K opened while it runs stops it.

const EXPERIMENT = 'electrical-power';
const bench = circuitBench({ station: POWER, board: 'power-baseboard' });
const SAVE = sceneSave(WING_SCENE, [bench.stand.x, 0, bench.stand.z], bench.between(0, 1));
const SWITCH = bench.between(0, 1, 0.03);

/** The completed experiments of the save in storage, as it is now (not the game's memory). */
const savedCompletions = (page: Page) =>
  page.evaluate(() => {
    const text = localStorage.getItem('simlab.save.slot-1');
    return text === null
      ? null
      : (JSON.parse(text) as { progression: { completedExperiments: string[] } }).progression
          .completedExperiments;
  });

/** The bench assembled by hand: R1 + R2 in series with K and the ammeter, the voltmeter across. */
async function assemble(page: Page, aim: Aim) {
  await bench.fitBoard(page, aim);
  await bench.fit(page, aim, 'power-supply');
  await bench.plugSupply(page, aim, 'power-supply');
  await bench.fit(page, aim, 'power-leads');
  await bench.plug(page, aim, 'power-switch', 0, 1);
  await bench.plug(page, aim, 'power-ammeter', 1, 2);
  await bench.plug(page, aim, 'power-resistor-10', 2, 3);
  await bench.plug(page, aim, 'power-resistor-20', 3, 4);
  await bench.plug(page, aim, 'power-voltmeter', 5, 6);
  await bench.lead(page, aim, bench.plus, bench.hole(0));
  await bench.lead(page, aim, bench.hole(4), bench.minus);
  await bench.lead(page, aim, bench.hole(2), bench.hole(5));
  await bench.lead(page, aim, bench.hole(6), bench.hole(4));
  await bench.expectStation(page, 'configured voltage=12 ');
}

/** RUN by hand: switch K closed (E on it), read by the game. */
async function run(page: Page, aim: Aim) {
  await bench.on(page, aim, SWITCH, 'Close the switch');
  await bench.expectStation(page, 'running ');
}

/** The catalog's mark for electrical power, from the menu (opened and closed again). */
async function catalogMark(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Experiment catalog' }).click();
  const mark = await page
    .locator(`.menu-catalog-item[data-experiment="${EXPERIMENT}"] .menu-run`)
    .textContent();
  await page.getByRole('button', { name: 'Back to the main menu' }).click();
  return mark ?? '';
}

test('a run that ends by itself is saved as completed when it ends, and survives a reload', async ({
  page,
}) => {
  test.setTimeout(600_000);
  const errors = await continueInto(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  expect(await savedCompletions(page)).toEqual([]);
  await assemble(page, aim);
  await run(page, aim);
  // The model ends it: completed — and in storage now, with no door and no reload.
  await bench.expectStation(page, 'completed ', 60_000);
  await expect.poll(() => savedCompletions(page)).toEqual([EXPERIMENT]);

  await page.reload();
  expect(await catalogMark(page)).toBe('Run completed');
  await menuContinue(page);
  await expectDebug(page, 'Scene', WING_SCENE);
  await expectDebug(page, 'Completed', EXPERIMENT);
  expect(errors).toEqual([]);
});

test('a stopped run is not completed, before or after a reload', async ({ page }) => {
  test.setTimeout(600_000);
  const errors = await continueInto(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await assemble(page, aim);
  await run(page, aim);
  // STOP by hand: K opened while the run is on.
  await bench.on(page, aim, SWITCH, 'Open the switch');
  await bench.expectStation(page, 'stopped ');
  expect(await savedCompletions(page)).toEqual([]);

  await page.reload(); // leaving the page saves too: still nothing completed
  expect(await savedCompletions(page)).toEqual([]);
  expect(await catalogMark(page)).toBe('Not yet run to the end');
  expect(errors).toEqual([]);
});

test('a run left running for the main menu is not completed', async ({ page }) => {
  test.setTimeout(600_000);
  const errors = await continueInto(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await assemble(page, aim);
  await run(page, aim);
  await page.keyboard.press('Escape');
  await expectDebug(page, 'Phase', 'playing · paused');
  await page.getByRole('button', { name: 'Back to the main menu' }).click();
  await page.getByRole('button', { name: 'Save and go to the main menu' }).click();
  await expectDebug(page, 'Phase', 'menu');
  expect(await savedCompletions(page)).toEqual([]);

  await page.reload();
  expect(await catalogMark(page)).toBe('Not yet run to the end');
  await menuContinue(page);
  await expectDebug(page, 'Scene', WING_SCENE);
  await expectDebug(page, 'Completed', '—');
  await bench.expectStation(page, 'configured '); // no run came back
  expect(errors).toEqual([]);
});
