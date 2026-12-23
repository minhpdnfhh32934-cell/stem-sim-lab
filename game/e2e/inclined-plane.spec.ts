import { expect, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  drag,
  fit,
  type HandStation,
  itemOf,
  onApparatus,
  turn,
  pieceFor,
  squareHeld,
  take,
  wingHand,
  closeTablet,
  openTablet,
  tabletPanel,
} from './byHand';
import { continueInto, sceneSave } from './saves';
import { D_TABLET, DYNAMICS, INCLINE, roomMiddle } from './station';
import {
  afterFrame,
  Aim,
  approach,
  expectDebug,
  handsFree,
  menuContinue,
  openResults,
  shot,
  use,
  type Vec3,
} from './support';

// The inclined plane by hand (Phase N3), since N11 phase 2a (2026-12-14) at work on its own bench in
// the Dynamics room, in the real app: found in the catalog, reached by Continue from a save of a
// player in front of its board (no developer jump), played with keyboard and mouse: read the board;
// each piece fetched from its shelf IP beside the bench (IP2: the ramp support, the levelling foot,
// the dry steel strip; IP1: the release stop, the block, the data logger and the motion sensor; IP3:
// a 0.4 kg plate), carried to the ramp and fitted (E aimed at the ramp's base); the foot turned until the base is
// level; the release stop dragged up the ramp to L = 1.5 m; the support turned to 45°; the block
// taken hold of against the stop and let go (RUN): it slides; a, t and v on the data logger against
// Newton's second law written out here; reload: the assembly comes back. The targets come from the
// content (e2e/station.ts: the ramp as it stands at work) and the unit test that works the same steps
// (InclinedPlaneStation.test.ts).

const ROOM = DYNAMICS;
const RAMP = {
  position: INCLINE.apparatus.position,
  rotationY: INCLINE.apparatus.rotationY,
  item: 'incline-ramp',
};
const piece = (name: string) => INCLINE.piece(`incline-${name}`);
const STATION: HandStation = {
  // The base board's slab towards the stand's end, under the raised ramp.
  ...wingHand(INCLINE, onApparatus(RAMP, [-0.6, 0.015, 0.05])),
  // 0.2 m towards the ramp's foot (its local +x), as before the bench (Phase N3).
  stand: INCLINE.floor(0.2, 1.45),
  // Back from shelf IP 0.6 m straight out first: turned for the stand at the shelf, a thin plate
  // carried caught on the bench's end and was let go as stuck (GPU lane, 2026-12-14).
  wayOut: 0.6,
};
const FROM: Vec3 = [STATION.stand.x, 0, STATION.stand.z];
/** The ramp's heading (°), as it stands at work. */
const RAMP_YAW = Math.round((RAMP.rotationY * 180) / Math.PI);
/** Phase N8d: the pieces fitted in detail: `true` goes on either way along, `false` one way. */
const SQUARED: Record<string, boolean> = {
  support: false,
  'strip-steel': true,
  stop: true,
};
const DEG = Math.PI / 180;

/** A point of the raised ramp: `x` along it (−: up it) and `y` up from its underside, from the hinge. */
function onRamp(x: number, y: number, deg: number, z = 0): Vec3 {
  const [hx, hy] = itemOf('incline-ramp').bench!.top;
  const h = itemOf('incline-ramp').visual.size[1];
  const t = deg * DEG;
  return onApparatus(RAMP, [
    hx + x * Math.cos(t) + y * Math.sin(t),
    hy - h / 2 - x * Math.sin(t) + y * Math.cos(t),
    z,
  ]);
}
const FOOT = onApparatus(RAMP, [0.91, 0.0025, 0.13]);
/**
 * The stop's end towards the stand (it is 0.15 m across the ramp, the block 0.05): from the stand,
 * level with the raised stop, a view to its middle meets the block and its plate first (GPU lane,
 * 2026-12-14; the old hall's spec was written blind).
 */
const stopEnd = (L: number, deg: number) => onRamp(-(0.2 + L + 0.0475), 0.041, deg, 0.06);
const blockAt = (L: number, deg: number) => onRamp(-(0.2 + L), 0.051, deg);
const LOGGER = onApparatus(RAMP, [0.35, 0.03, 0.17]);

// Dry steel on steel (Serway & Jewett, Table 5.1: μs 0.74, μk 0.57) at 45°, L = 1.5 m, from rest.
const A = 9.81 * (Math.sin(45 * DEG) - 0.57 * Math.cos(45 * DEG)); // 2.983 m/s²
const TIME = Math.sqrt((2 * 1.5) / A);
const SPEED = Math.sqrt(2 * A * 1.5);

/** A player in Dynamics in front of the inclined-plane board, looking at it. */
const SAVE = sceneSave(
  'physics-lab',
  [INCLINE.boardStand.x, 0, INCLINE.boardStand.z],
  INCLINE.board,
);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expect(page.locator('.debug-text')).toContainText(
    new RegExp(`Station:\\s+${ROOM}/incline ${pattern}`),
    { timeout },
  );
}

test('inclined plane by hand: fetch and fit, level, L and θ by hand, let go, read the logger, reload', async ({
  page,
}) => {
  test.setTimeout(2_400_000);
  await page.goto('/');
  const catalog = page.locator('.menu-catalog');
  const item = catalog.locator('.menu-catalog-item[data-experiment="inclined-plane"]');
  await page.getByRole('button', { name: 'Experiment catalog' }).click();
  await expect(item.locator('.menu-place')).toHaveText('Played in Physics Laboratory · Dynamics');

  const errors = await continueInto(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectDebug(page, 'Room', ROOM);
  await expectStation(page, 'idle angle=30 surface=3 mass=0.5 length=1 step 0/7');

  // 1. Read the board.
  await use(page, aim, INCLINE.board, INCLINE.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/7');

  // 2. The pieces from the shelf, fitted in order: steel on steel, 0.5 kg in all.
  for (const name of ['support', 'foot', 'strip-steel', 'stop', 'block', 'plate-400g']) {
    const either = SQUARED[name];
    if (either === undefined) {
      await fit(page, aim, STATION, piece(name));
      continue;
    }
    // Phase N8d: the support goes in one way only, the strip and the stop either way along (not
    // across): squared to the ramp, then E.
    const id = await take(page, aim, STATION, piece(name));
    await squareHeld(page, id, RAMP_YAW, either);
    await aim.at(STATION.fitAt);
    await page.keyboard.press('e');
    await afterFrame(page);
    await expectDebug(page, 'Holding', '—');
  }
  await expectStation(page, 'idle angle=30 surface=4 mass=0.5 length=1 step 2/7');

  // 3. The levelling foot turned down to level (360° off, a quarter turn a press).
  await approach(page, aim, STATION.stand.x, STATION.stand.z);
  await turn(page, aim, FOOT, pieceFor(page, piece('foot')), 'g', 4);
  await expectStation(page, '.* step 3/7');

  // 4. The release stop dragged up the ramp to L = 1.5 m (RUN waits for L set by hand); the
  //    support turned to its next detent, 45° (aimed at its knob on the stand's rod, waiting for
  //    the hand action to finish before checking the new angle).
  await drag(page, aim, FROM, stopEnd(1, 30), stopEnd(1.5, 30), 'Drag the Release stop');
  await expectStation(page, 'configured angle=30 surface=4 mass=0.5 length=1.5 ');
  // The knob is just behind the raised ramp seen from the stand: a view to the box's centre
  // grazes the ramp's strip (the ramp occludes it), so it is aimed 2 cm up, still in its 5 cm box.
  const knob = await aimAtBox(page, aim, piece('support'), 0);
  await aim.at([knob[0], knob[1] + 0.02, knob[2]]);
  await expectDebug(page, 'Focus', pieceFor(page, piece('support')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the');
  await page.keyboard.press('e');
  await afterFrame(page);
  // The hand action (3.8 s) and, the knob being above the hand's reach, the climb onto the bench.
  await expect(page.locator('.debug-text')).toContainText(/Action:\s+—/, { timeout: 60_000 });
  await handsFree(page);
  await expectStation(page, 'configured angle=45 surface=4 mass=0.5 length=1.5 step 4/7', 30_000);

  // 5. The data logger and the motion sensor: a reading needs its instrument.
  await fit(page, aim, STATION, piece('logger'));
  await fit(page, aim, STATION, piece('motion-sensor'));

  // 6. The block taken hold of against the stop and let go: it slides to the end.
  await approach(page, aim, STATION.stand.x, STATION.stand.z);
  await drag(page, aim, FROM, blockAt(1.5, 45), null, 'Drag the Block');
  await expectStation(page, '(running|completed)');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not level']);
  await expectStation(
    page,
    `completed .* acceleration=${A.toFixed(3)} travelTime=${TIME.toFixed(3)} finalSpeed=${SPEED.toFixed(3)} slides=1.000 .* step 5/7`,
    60_000,
  );
  await shot(page, 'inclined-plane-1-slid');

  // 7. E on the data logger: a and t beside the theory, the class beside the number, the graph.
  const panel = await openResults(page, aim, LOGGER, pieceFor(page, piece('logger')));
  await expect(panel.locator('h2')).toContainText('inclined plane');
  const result = (id: string) => panel.locator(`tr[data-result="${id}"]`);
  await expect(result('slides').locator('.measured')).toContainText('Slides');
  await expect(result('acceleration').locator('.theory')).toHaveText(`${A.toFixed(3)} m/s²`);
  await expect(result('acceleration').locator('.measured')).toHaveText(`${A.toFixed(3)} m/s²`);
  await expect(result('travelTime').locator('.measured')).toHaveText(`${TIME.toFixed(3)} s`);
  await expect(panel.locator('svg[data-graph="energy-distance"]')).toBeVisible();
  await expectStation(page, 'completed .* step 6/7');
  await shot(page, 'inclined-plane-2-results');

  // On a tablet from the dock TD, before the block is steadied (RESET ends the current run): the
  // result beside its theory, the runs kept, the guide's steps.
  const tablet = await openTablet(page, aim, STATION, D_TABLET, roomMiddle(DYNAMICS));
  await expect(tabletPanel(page).locator('tr[data-result="acceleration"] .measured')).toContainText(
    A.toFixed(3),
  );
  await expect(tabletPanel(page).locator('tr[data-result="acceleration"] .theory')).not.toBeEmpty();
  await closeTablet(page, aim, tablet, STATION);

  // 8. Steady the block where it stopped, at the end of the ramp (RESET).
  await use(page, aim, blockAt(0, 45), pieceFor(page, piece('block')), 'Steady the Block, 0.1 kg');
  await expectStation(page, 'configured .* step 7/7');
  expect(errors).toEqual([]);

  // 9. Reload and Continue: the pieces come back fitted, the settings as left, no run.
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured angle=45 surface=4 mass=0.5 length=1.5 ');
  expect(errors).toEqual([]);
});
