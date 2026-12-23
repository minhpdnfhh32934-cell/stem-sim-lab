import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { pieceFor } from './byHand';
import { circuitBench } from './circuitByHand';
import { continueInto, sceneSave } from './saves';
import { EMF, WING_SCENE } from './station';
import { Aim, expectDebug, exportRun, freeMouse, readCsv, shot } from './support';

// Phase 14B in the real app: a station's data analysis — since Phase N11 a cell's EMF at its bench
// in Electricity (the Hooke's law spring stand it used is parked with the old hall). The circuit is
// assembled by hand from the bench's shelf CE (as cell-emf.spec: the new cell as the source, K, the
// ammeter and the rheostat round one loop, the voltmeter across the cell, both meters zeroed), then
// three runs, the rheostat slid down between them to its next marks (4, 2, 1 Ω: "change only the
// rheostat between runs") — then, on the board's results, the runs as one table and a straight line fitted
// through the points the player keeps: U = E − r·I, its intercept the EMF and its slope −r; ticking
// runs out and back updates the fit and its graph; one point is not enough; the table and fit export
// as CSV; the run view, comparison and run CSV still work; a narrow window still fits. Everything
// is read from the page, nothing from pixels.

const bench = circuitBench({ station: EMF, board: 'emf-baseboard' });
const AMMETER_AT = bench.at(0.82, 0.926, -0.017);
const VOLTMETER_AT = bench.at(0.82, 0.926, 0.333);
const SAVE = sceneSave(WING_SCENE, [bench.stand.x, 0, bench.stand.z], EMF.board);
const [E, r] = [1.5, 0.3]; // the new cell (content: cell-new)
const point = (R: number) => {
  const I = E / (R + r);
  return { I, U: E - I * r };
};
/** The rheostat on its marks (1, 2, 4, 6 or 10 Ω: off a mark it is not wired, and RUN waits). */
const RHEOSTAT = [4, 2, 1];
const K = bench.between(0, 1, 0.03);
const SLIDER = bench.between(2, 3, 0.03);

/** The cell-emf circuit assembled by hand, its meters zeroed, the rheostat at 4 Ω. */
async function assemble(page: Page, aim: Aim) {
  await bench.fitBoard(page, aim);
  await bench.fit(page, aim, 'emf-leads');
  await bench.zero(page, aim, 'emf-ammeter', AMMETER_AT, 3);
  await bench.zero(page, aim, 'emf-voltmeter', VOLTMETER_AT, -2);
  await bench.plug(page, aim, 'emf-cell-new', 5, 6);
  await bench.plug(page, aim, 'emf-switch', 0, 1);
  await bench.plug(page, aim, 'emf-ammeter', 1, 2, AMMETER_AT);
  await bench.plug(page, aim, 'emf-rheostat', 2, 3);
  await bench.plug(page, aim, 'emf-voltmeter', 11, 12, VOLTMETER_AT);
  await bench.lead(page, aim, bench.hole(5), bench.hole(0));
  await bench.lead(page, aim, bench.hole(3), bench.hole(6));
  await bench.lead(page, aim, bench.hole(5), bench.hole(11));
  await bench.lead(page, aim, bench.hole(12), bench.hole(6));
  for (let i = 0; i < 6; i++) await bench.on(page, aim, SLIDER, 'Slide down', 'g');
  await bench.expectStation(page, 'configured cell=0 rheostat=4');
}

test("a cell's EMF, analysed: a table of runs, a fitted line, points ticked in and out", async ({
  page,
}) => {
  test.setTimeout(900_000);
  const errors = await continueInto(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await assemble(page, aim);

  // 1. Three runs, the rheostat down to its next mark between them: K closed, the run ends, K opened (the
  // finished run stays on the station's line until K closes again: that resets it and runs).
  for (const [i, R] of RHEOSTAT.entries()) {
    if (i > 0) {
      await bench.on(page, aim, K, 'Open the switch');
      for (let n = RHEOSTAT[i - 1]! - R; n > 0; n--) {
        await bench.on(page, aim, SLIDER, 'Slide down', 'g');
      }
    } else {
      await bench.expectStation(page, `configured cell=0 rheostat=${R}`);
    }
    await bench.on(page, aim, K, 'Close the switch');
    const { U, I } = point(R);
    await bench.expectStation(
      page,
      `completed cell=0 rheostat=${R} .* voltage=${U.toFixed(3)} current=${I.toFixed(3)}`,
      60_000,
    );
  }

  // 2. The analysis: the runs, from their records, and the fitted line.
  await aim.at(bench.rim);
  await expectDebug(page, 'Focus', pieceFor(page, bench.board));
  await page.keyboard.press('e');
  const panel = page.locator('.results-panel');
  await expect(panel).toBeVisible();
  await freeMouse(page);
  await panel.getByRole('button', { name: 'Analyse the runs: table and fitted line' }).click();
  await expect(panel.locator('h2')).toHaveText(
    'EMF and internal resistance of a cell — data analysis',
  );
  const table = panel.locator('table.analysis-table');
  const rows = table.locator('tr[data-run]');
  await expect(rows).toHaveCount(3);
  for (const [i] of RHEOSTAT.entries()) {
    await expect(rows.nth(i)).toHaveAttribute('data-run', String(i + 1));
  }
  const fit = (name: string) => panel.locator(`table.analysis-fit tr[data-fit="${name}"] td`);
  await expect(fit('n')).toHaveText('3 of 3');
  const slopeText = (await fit('slope').textContent()) ?? '';
  expect(slopeText).toMatch(/^[−-][\d.]+ ± [\d.e−-]+ Ω$/);
  const slope = parseFloat(slopeText.replace('−', '-'));
  expect(Math.abs(slope + r)).toBeLessThan(0.01); // −r, within 0.01 Ω of the cell's r
  expect(Number(await fit('r2').textContent())).toBeGreaterThan(0.999);
  const chart = panel.locator('svg[data-analysis]');
  await expect(chart.locator('circle.dot')).toHaveCount(3);
  await expect(chart.locator('polyline[data-line="fit"]')).toHaveCount(1);
  await shot(page, 'analysis-1-fit');

  // 3. Run 2 left out: two points, a line through both — said to prove nothing.
  await panel.getByRole('checkbox', { name: 'Use run 2 in the fit' }).uncheck();
  await expect(fit('n')).toHaveText('2 of 3');
  await expect(rows.nth(1)).toHaveAttribute('data-used', 'false');
  await expect(chart.locator('circle.dot')).toHaveCount(2);
  await expect(panel.locator('.analysis-message')).toContainText('Two points always lie');

  // 4. Run 1 out too: one point, no line, and the reason.
  await panel.getByRole('checkbox', { name: 'Use run 1 in the fit' }).uncheck();
  await expect(panel.locator('table.analysis-fit')).toHaveCount(0);
  await expect(panel.locator('.analysis-message')).toContainText(
    'No line: a fit needs at least 2 usable points, and 1 is ticked.',
  );
  await expect(chart.locator('polyline[data-line="fit"]')).toHaveCount(0);
  await panel.getByRole('checkbox', { name: 'Use run 1 in the fit' }).check();
  await panel.getByRole('checkbox', { name: 'Use run 2 in the fit' }).check();
  await expect(fit('n')).toHaveText('3 of 3');
  expect(parseFloat(((await fit('slope').textContent()) ?? '').replace('−', '-'))).toBe(slope);

  // 5. The table and the fit as CSV: every listed run, its included flag, the fit apart.
  await panel.getByRole('checkbox', { name: 'Use run 2 in the fit' }).uncheck();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Export the table and the fit as CSV' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^simlab-cell-emf-analysis-voltage-current/);
  const csv = readCsv(readFileSync(await download.path(), 'utf8'));
  expect(csv.header.slice(0, 2)).toEqual(['run', 'included']);
  expect(csv.rows.map((row) => [row[0], row[1]])).toEqual([
    [1, 1],
    [2, 0],
    [3, 1],
  ]);
  expect(csv.meta.some((l) => l.startsWith('# Fit: n = 2; a = '))).toBe(true);
  await panel.getByRole('checkbox', { name: 'Use run 2 in the fit' }).check();

  // 6. Back to the runs: the view, comparison and run CSV as before.
  await panel.getByRole('button', { name: 'Back to the run' }).click();
  await expect(panel.locator('h2')).toContainText('EMF and internal resistance of a cell');
  await panel.getByRole('checkbox', { name: 'Select run 1' }).check();
  await panel.getByRole('checkbox', { name: 'Select run 2' }).check();
  await expect(panel.locator('h2')).toContainText('comparing runs #1, #2');
  const run1 = await exportRun(page, panel, 1);
  expect(run1.name).toBe('simlab-cell-emf-run-001.csv');

  // 7. A narrow window: the analysis still fits, its table scrolling inside the panel.
  await page.setViewportSize({ width: 430, height: 820 });
  await panel.getByRole('button', { name: 'Analyse the runs: table and fitted line' }).click();
  await expect(table.locator('tr[data-run]')).toHaveCount(3);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const box = await panel.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 430).toBe(true);
  await shot(page, 'analysis-2-narrow');
  expect(errors).toEqual([]);
});
