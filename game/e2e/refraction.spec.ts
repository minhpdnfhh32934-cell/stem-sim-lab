import { expect, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  closeTablet,
  dragAlong,
  type HandStation,
  openTablet,
  pieceFor,
  seatHeld,
  squareHeld,
  tabletPanel,
  take,
  wingHand,
} from './byHand';
import { OPTICS, O_TABLET, readBoard, REFRACTION as AT_REFRACTION, roomMiddle } from './station';
import {
  afterFrame,
  Aim,
  approach,
  continueFrom,
  expectDebug,
  labSave,
  openResults,
  shot,
} from './support';

// Phase N5-B in the real app, in the Optics darkroom since N11 phase 2b (2026-12-15): refraction
// by hand on its own bench with its parts on shelf RF beside it. Found in the catalog; Continue
// from a save before its board; read the board; fetch the protractor disc, the crown-glass block
// and the ray box from shelf RF (RF1, RF2), fitting each aimed at the board (its step decides
// where); slide the ray box until its ray passes through the disc's centre (left button); turn its
// stop to 40° (E on its knob); switch it on (E on its rocker: RUN, swung from 0° to 40°); E on the
// disc: r against Snell's law written out here and the disc's reading at d = 1°; read on a tablet
// from dock TO; the run marked in the catalog.

const STATION_ID = AT_REFRACTION.id;
const piece = (name: string) => AT_REFRACTION.piece(`refraction-${name}`);
const STATION: HandStation = wingHand(
  AT_REFRACTION,
  AT_REFRACTION.onApparatus(0.15, -0.02, 0.15), // the board's corner, clear of the disc and every piece
);
/** The ray box on its mount, 4 mm aside as fitted. */
const RAY_BOX = AT_REFRACTION.onApparatus(-0.127, 0.0045, 0.004);
/** The disc, read beside the block and the ray box. */
const DISC_READ = AT_REFRACTION.onApparatus(-0.06, -0.0185, 0.09);
/** The board's heading (°). */
const BOARD_YAW = AT_REFRACTION.frame.degrees;

// Snell's law from air into crown glass, written out here: sin 40° = 1.52·sin r.
const R = (Math.asin(Math.sin((40 * Math.PI) / 180) / 1.52) * 180) / Math.PI; // 25.017°

const SAVE = labSave(
  [AT_REFRACTION.boardStand.x, 0, AT_REFRACTION.boardStand.z],
  AT_REFRACTION.board,
);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test('refraction by hand: fetch the disc, the block and the ray box; align; 40°; switch on; Snell', async ({
  page,
}) => {
  test.setTimeout(900_000);
  await page.goto('/');
  const catalog = page.locator('.menu-catalog');
  const item = catalog.locator('.menu-catalog-item[data-experiment="refraction"]');
  await page.getByRole('button', { name: 'Experiment catalog' }).click();
  await expect(item.locator('.menu-place')).toHaveText('Played in Physics Laboratory · Optics');
  await expect(item.locator('.menu-run')).toHaveText('Not yet run to the end');

  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectDebug(page, 'Room', OPTICS);
  await expectStation(page, 'idle index=1.49 direction=0 angle=20 resolution=1 step 0/8');
  await readBoard(page, aim, AT_REFRACTION);
  await expect(page.locator('.hud-toast').last()).toContainText('Refraction — instructions');

  // 1. From shelf RF (RF1, RF2): the disc, the crown-glass block (n on its label), the ray box.
  // Phase N8d: squared to the board first: the block goes on either way along (symmetric; across
  // is refused, kept in the hand), the ray box one way round (reversible: the other way its ray
  // leaves away from the disc), the disc any way.
  for (const name of ['disc', 'block-crown', 'ray-box']) {
    const id = await take(page, aim, STATION, piece(name));
    await squareHeld(page, id, BOARD_YAW, name === 'block-crown');
    await aim.at(STATION.fitAt);
    await expect(page.locator('.hud-prompt')).toContainText('Fit the');
    await seatHeld(page, aim);
  }
  await expectStation(page, 'configured index=1.52 direction=0 angle=20 resolution=1 step 2/8');
  // Fitted 4 mm off the centre line, the ray box is an adjustment off: its notice comes with RUN
  // (StationSystem.run, D5), not with the fit — and it is aligned before RUN here.

  // 2. The ray box slid 4 mm onto the centre line (left button).
  await approach(page, aim, STATION.stand.x, STATION.stand.z);
  await dragAlong(
    page,
    aim,
    RAY_BOX,
    AT_REFRACTION.frame.axis(0, 0, 1),
    -0.004,
    'Drag the Ray box',
  );
  await expectStation(page, 'configured .* step 3/8');

  // 3. Its stop turned to 40° (E on its knob), then switched on (E on its rocker): RUN.
  const rayBox = pieceFor(page, piece('ray-box'));
  await aimAtBox(page, aim, piece('ray-box'), 'turn-up', { slide: 0 });
  await expectDebug(page, 'Focus', rayBox);
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Ray box up');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, 'configured index=1.52 direction=0 angle=40 resolution=1 step 4/8');
  await aimAtBox(page, aim, piece('ray-box'), 'switch-on', { slide: 0 });
  await expectDebug(page, 'Focus', rayBox);
  await expect(page.locator('.hud-prompt')).toContainText('Switch on the Ray box');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(
    page,
    `completed .* incidence=40.000 reflection=40.000 tir=0.000 .* refraction=${R.toFixed(3)} .* step 5/8`,
    60_000,
  );
  await aim.at(AT_REFRACTION.onApparatus(0, 0, 0));
  await page.waitForTimeout(400);
  await shot(page, 'refraction-1-rays');

  // 4. E on the disc: r beside Snell's law, no total internal reflection, the disc's reading.
  const panel = await openResults(page, aim, DISC_READ, pieceFor(page, piece('disc')));
  await expect(panel.locator('h2')).toContainText('Refraction');
  await expect(panel.locator('h2')).toContainText('run 1 (completed)');
  const result = (id: string) => panel.locator(`tr[data-result="${id}"]`);
  await expect(result('refraction').locator('.theory')).toHaveText(`${R.toFixed(3)} °`);
  await expect(result('refraction').locator('.measured')).toHaveText(`${R.toFixed(3)} °`);
  await expect(result('tir').locator('.measured')).toContainText('(No)');
  await expect(
    panel.locator('table.results-reading[data-reading="refraction"] td').first(),
  ).toHaveText(`${Math.round(R)} °`); // the nearest whole degree, at d = 1°
  await expect(panel.locator('svg[data-graph="refraction-incidence"]')).toBeVisible();
  await expectStation(page, 'completed .* step 6/8');
  await shot(page, 'refraction-2-results');
  // Looking away puts the results away (Esc would pause the game: it frees the mouse only for a
  // player whose pointer is captured, which Playwright's Escape does not release).
  await aim.at(roomMiddle(OPTICS));
  await expect(panel).toBeHidden();

  // 5. On a tablet from dock TO: the result beside its theory, the runs kept, the guide's steps.
  const tablet = await openTablet(page, aim, STATION, O_TABLET, roomMiddle(OPTICS));
  await expect(tabletPanel(page).locator('tr[data-result="refraction"] .measured')).toHaveText(
    `${R.toFixed(3)} °`,
  );
  await expect(tabletPanel(page).locator('tr[data-result="refraction"] .theory')).not.toBeEmpty();
  await closeTablet(page, aim, tablet, STATION);

  // 6. Back in the menu (the game saves on leaving the page): the run is marked in the catalog.
  await page.reload();
  await page.getByRole('button', { name: 'Experiment catalog' }).click();
  await expect(item.locator('.menu-run')).toHaveText('Run completed');
  expect(errors).toEqual([]);
});
