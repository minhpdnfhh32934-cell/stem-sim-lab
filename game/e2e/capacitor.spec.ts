import { expect, test } from '@playwright/test';
import { circuitBench } from './circuitByHand';
import { continueInto, sceneSave } from './saves';
import { RC, readBoard, WING_SCENE } from './station';
import { Aim, expectDebug } from './support';

// Phase N4-A in the real app: charging a capacitor by hand at its bench in Electricity (Phase N11:
// its own bench, its parts on shelf CP beside it). From a save of a player at the bench: the board
// read; the baseboard (CP2) fitted, the supply, the leads and the stopwatch (CP1); the two-way
// switch (CP1), the 1 kΩ resistor and the 470 µF capacitor (CP3) plugged in — the capacitor first
// backwards (RUN refused: safety), then turned round — and led from the supply's + to its −; the
// switch thrown to charge: RUN. τ = R·C = 0.47 s written out here.

const bench = circuitBench({ station: RC, board: 'rc-baseboard' });
/** The stopwatch as it is fitted: on the mat's right, before the board. */
const STOPWATCH = bench.at(0.4, 0.92, 0.363);
const TAU = 1000 * 0.00047;
const SAVE = sceneSave(WING_SCENE, [bench.stand.x, 0, bench.stand.z], RC.board);

test('capacitor by hand: wired backwards refused, turned round, thrown to charge, τ = R·C', async ({
  page,
}) => {
  test.setTimeout(1_200_000); // trips to the shelf beside the bench at a few frames a second
  const errors = await continueInto(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectDebug(page, 'Room', RC.room);
  await bench.expectStation(page, 'idle resistance=1000 capacitance=0.001 supply=6');

  await readBoard(page, aim, RC);
  await bench.fitBoard(page, aim);
  await bench.fit(page, aim, 'rc-supply');
  await bench.plugSupply(page, aim, 'rc-supply'); // not plugged in, nothing would charge
  await bench.fit(page, aim, 'rc-leads');
  await bench.fit(page, aim, 'rc-stopwatch');

  // The switch on 0-1, R on 1-2, C on 2-3 — plugged with its + at 2, then turned round (E) to
  // show the refusal first; + → 0, 3 → −.
  await bench.plug(page, aim, 'rc-switch', 0, 1);
  await bench.plug(page, aim, 'rc-resistor-1000', 1, 2);
  await bench.plug(page, aim, 'rc-capacitor-470', 2, 3);
  await bench.lead(page, aim, bench.plus, bench.hole(0));
  await bench.lead(page, aim, bench.hole(3), bench.minus);
  await bench.expectStation(page, 'configured resistance=1000 capacitance=0.00047 supply=6');
  await bench.on(page, aim, bench.between(2, 3, 0.03), 'Turn it round'); // backwards now
  await bench.on(page, aim, bench.between(0, 1, 0.03), 'Close the switch');
  await expect(page.locator('.hud-toast.warn').last()).toContainText('wired backwards');
  await bench.on(page, aim, bench.between(0, 1, 0.03), 'Open the switch');
  await bench.on(page, aim, bench.between(2, 3, 0.03), 'Turn it round'); // + towards + again

  await bench.on(page, aim, bench.between(0, 1, 0.03), 'Close the switch');
  await bench.expectStation(page, 'running');
  await bench.expectStation(page, `completed .* timeConstantSeen=${TAU.toFixed(3)}`, 60_000);
  // The stopwatch's reading (E on it): τ to 0.01 s.
  await aim.at(STOPWATCH);
  await expectDebug(page, 'Focus', `${RC.room}/`);
  await page.keyboard.press('e');
  const panel = page.locator('.results-panel');
  await expect(panel).toBeVisible();
  // Read to the stopwatch's 0.01 s, printed with at least 3 decimals (formatResult): 0.470 s.
  await expect(panel.locator('tr[data-result="timeConstantSeen"] .measured')).toHaveText(
    `${TAU.toFixed(3)} s`,
  );
  expect(errors).toEqual([]);
});
