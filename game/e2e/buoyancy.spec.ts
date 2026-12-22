import { expect, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  closeTablet,
  drag,
  fit,
  type HandStation,
  openTablet,
  pieceFor,
  press,
  slotOf,
  squareHeld,
  tabletPanel,
  take,
  wingHand,
} from './byHand';
import { BUOYANCY as AT_BUOYANCY, frameOf, M_TABLET, MATTER, roomMiddle } from './station';
import {
  afterFrame,
  Aim,
  approach,
  continueFrom,
  EYE_HEIGHT,
  expectDebug,
  labSave,
  menuContinue,
  openResults,
  use,
  type Vec3,
} from './support';

// Phase N3 in the real app: density and buoyancy by hand, since N11 phase 2b (2026-12-15) at work
// on its own bench in Fluids, Heat & Gases with its parts on shelf BY beside it. Continue from a
// save before its board, read it; fetch the force sensor and data logger (BY1), a 40 mm copper cube
// (BY2) and the bottle of salt water (BY3), fitting each aimed at the rig (its step decides where);
// plug the sensor's lead into the logger, pour the can to its spout, tare the sensor with the cube
// in air (its screw, G); take hold of the carriage at its top latch and let go (RUN). The logger
// reads W, W′, F_b, V and ρ against theory; read again on a tablet from dock TM. Reload and
// Continue: the assembly comes back fitted.

const STATION_ID = AT_BUOYANCY.id;
const piece = (name: string) => AT_BUOYANCY.piece(`buoyancy-${name}`);
const RIG_YAW = frameOf(STATION_ID).degrees;
const onRig = (x: number, y: number, z: number): Vec3 => AT_BUOYANCY.onApparatus(x, y, z);
const AT_RIG = AT_BUOYANCY.stand;
const FROM_RIG: Vec3 = [AT_RIG.x, 0, AT_RIG.z];
// The stand's rod, clear of the carriage, the can and the logger.
const RIG_STATION: HandStation = wingHand(AT_BUOYANCY, onRig(-0.19, 0.24, 0));
/** The force sensor on the carriage at its top latch (the cube 2 cm over the surface). */
const SENSOR = onRig(-0.04, 0.145, 0.01);
const LOGGER = onRig(-0.16, -0.29, 0.17);
/** The bottle at the can's mount (turned to pour). */
const BOTTLE = onRig(0.19, -0.21, -0.07);

// Archimedes, written out here: a 40 mm copper cube (8960 kg/m³) fully under salt water (1197.2).
const G = 9.81;
const V = 0.04 ** 3;
const W = 8960 * V * G;
const FB = 1197.2 * V * G;

const SAVE = labSave([AT_BUOYANCY.boardStand.x, 0, AT_BUOYANCY.boardStand.z], AT_BUOYANCY.board);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test('buoyancy by hand: assemble from shelf BY, tare, let the carriage go, read the logger, reload', async ({
  page,
}) => {
  test.setTimeout(1_800_000);
  expect(slotOf(piece('cube-cu-40')).shelf.id).toBe('BY2');
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(
    page,
    'idle objectDensity=2700 fluidDensity=998.2 edgeLength=0.03 forceResolution=0.01 step 0/6',
  );
  await use(page, aim, AT_BUOYANCY.board, AT_BUOYANCY.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/6');

  // 1. The pieces, each fitted aimed at the rig: the cube sets its material and edge, the bottle
  // the liquid. The force sensor is squared to the rig so its tare screw faces front.
  for (const name of ['force-sensor', 'cube-cu-40', 'logger', 'bottle-salt-water']) {
    if (name === 'force-sensor') {
      const id = await take(page, aim, RIG_STATION, piece(name));
      await squareHeld(page, id, RIG_YAW);
      await aim.at(RIG_STATION.fitAt);
      await page.keyboard.press('e');
      await afterFrame(page);
      await expectDebug(page, 'Holding', '—');
    } else {
      await fit(page, aim, RIG_STATION, piece(name));
    }
  }
  await expectStation(
    page,
    'configured objectDensity=8960 fluidDensity=1197.2 edgeLength=0.04 forceResolution=0.01 step 2/6',
  );

  // Phase N8d: the finishing actions. E at the logger plugs the sensor's lead; the bottle at the
  // can starts a turn short of the spout (2 mm) and is turned down half a turn a press: twice.
  await approach(page, aim, AT_RIG.x, AT_RIG.z);
  await press(
    page,
    aim,
    LOGGER,
    pieceFor(page, piece('logger')),
    "Plug the force sensor's lead into the logger",
  );
  await press(page, aim, BOTTLE, pieceFor(page, piece('bottle-salt-water')), 'Turn the', 'g', 2);

  // 2. Tared with the cube in air: its screw 1 off, half a turn a press (G turns it down).
  await approach(page, aim, AT_RIG.x, AT_RIG.z);
  await aimAtBox(page, aim, piece('force-sensor'), 'turn-down');
  await expectDebug(page, 'Focus', pieceFor(page, piece('force-sensor')));
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('g');
    await afterFrame(page);
  }
  await expectStation(page, 'configured .* step 3/6');

  // 3. The carriage taken hold of at its top latch and let go: RUN, no notice.
  await drag(page, aim, FROM_RIG, SENSOR, SENSOR, 'Drag the Force sensor');
  await expectStation(page, '(running|completed) objectDensity=8960');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not tared']);
  await expectStation(page, 'completed .* step 4/6', 120_000);

  // 4. E on the logger: the forces, the volume and the density against theory.
  const panel = await openResults(page, aim, LOGGER, pieceFor(page, piece('logger')));
  await expect(panel.locator('tr[data-result="weightInAir"] .measured')).toContainText(
    W.toFixed(3),
  );
  await expect(panel.locator('tr[data-result="buoyantForce"] .measured')).toContainText(
    FB.toFixed(3),
  );
  await expect(panel.locator('tr[data-result="apparentWeight"] .measured')).toContainText(
    (W - FB).toFixed(3),
  );
  await expect(panel.locator('tr[data-result="density"] .measured')).toContainText('8960');
  await expectStation(page, 'completed .* step 5/6');
  expect(errors).toEqual([]);

  // On a tablet from dock TM: the result beside its theory, the runs kept, the guide's steps.
  const tablet = await openTablet(page, aim, RIG_STATION, M_TABLET, roomMiddle(MATTER));
  await expect(tabletPanel(page).locator('tr[data-result="weightInAir"] .measured')).toContainText(
    W.toFixed(3),
  );
  await expect(tabletPanel(page).locator('tr[data-result="density"] .theory')).not.toBeEmpty();
  await closeTablet(page, aim, tablet, RIG_STATION);

  // 5. Reload and Continue: the pieces come back fitted, tared, no run.
  await aim.at(AT_BUOYANCY.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured objectDensity=8960 fluidDensity=1197.2 edgeLength=0.04');
  expect(errors).toEqual([]);
});
