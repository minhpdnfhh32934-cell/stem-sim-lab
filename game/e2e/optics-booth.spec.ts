import { expect, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  closeTablet,
  drag,
  dragAlong,
  type HandStation,
  openTablet,
  pieceFor,
  seatHeld,
  squareHeld,
  tabletPanel,
  take,
  turn,
  wingHand,
} from './byHand';
import { LENS, MIRROR, OPTICS, O_TABLET, readBoard, roomMiddle, YOUNG } from './station';
import {
  afterFrame,
  Aim,
  approach,
  continueFrom,
  EYE_HEIGHT,
  expectDebug,
  handsFree,
  keyFor,
  labSave,
  openResults,
  type Vec3,
} from './support';

// Phase N5-B in the real app: plane mirror, converging lens and double slit by hand, in the Optics
// darkroom since N11 phase 2b (2026-12-15; refraction: refraction.spec), each at work on its own
// bench with its parts on its shelf beside it (MR, CL, DS). The ripple tank is in Waves' darkroom
// since N11 phase 3 (ripple-tank.spec).

async function expectStation(page: Page, stationId: string, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${stationId} ${pattern}`, timeout);
}

/**
 * Phase N8d: a piece fetched, squared to its apparatus' heading `yaw` (°; `either`: half a turn
 * off too) with the wheel, aimed at the apparatus again and fitted (E). A piece that goes in one way
 * round (reversible: a mirror's glass, a ray box, a laser) must be squared the right way; one that
 * goes in any way sits as it was held, so it is squared too, for this spec's points to be on it.
 */
async function fitSquare(
  page: Page,
  aim: Aim,
  station: HandStation,
  entityId: string,
  yaw: number,
  either = false,
) {
  const id = await take(page, aim, station, entityId);
  await squareHeld(page, id, yaw, either);
  await aim.at(station.fitAt);
  await expect(page.locator('.hud-prompt')).toContainText('Fit the');
  await seatHeld(page, aim);
}

test('reflection by hand: disc, mirror, ray box; the mirror on its line; θ 45°; i′ = i', async ({
  page,
}) => {
  test.setTimeout(900_000);
  const station: HandStation = wingHand(MIRROR, MIRROR.onApparatus(0.15, -0.02, -0.15));
  const piece = (name: string) => MIRROR.piece(`mirror-${name}`);
  const errors = await continueFrom(
    page,
    labSave([MIRROR.boardStand.x, 0, MIRROR.boardStand.z], MIRROR.board),
  );
  const aim = new Aim(page);
  await aim.sync();
  await expectDebug(page, 'Room', OPTICS);
  await expectStation(page, MIRROR.id, 'idle rayAngle=30 mirrorTurn=0 resolution=1 step 0/8');
  await readBoard(page, aim, MIRROR);
  // Phase N8d: the mirror and the ray box go in one way round (reversible: the glass 2 mm off its
  // line, the beam away from the disc): all three squared to the board first.
  for (const name of ['disc', 'mirror', 'ray-box']) {
    await fitSquare(page, aim, station, piece(name), MIRROR.frame.degrees);
  }
  await expectStation(page, MIRROR.id, 'configured .* step 2/8');
  // The mirror slid 5 mm onto the disc's 90°–90° line (left button).
  await approach(page, aim, station.stand.x, station.stand.z);
  await dragAlong(
    page,
    aim,
    MIRROR.onApparatus(0, 0.0085, 0.005),
    MIRROR.frame.axis(0, 0, 1),
    -0.005,
    'Drag the Mirror on its turntable',
  );
  await expectStation(page, MIRROR.id, 'configured .* step 3/8');
  // The ray box's stop to 45° (E on its knob), then switched on (E on its rocker). Step aside so
  // the rocker on top of the ray box does not sit directly in front of the rear knob box.
  const side = MIRROR.floor(-0.8, 1.15);
  await approach(page, aim, side.x, side.z, 0.15);
  await aimAtBox(page, aim, piece('ray-box'), 'turn-up');
  await expectDebug(page, 'Focus', pieceFor(page, piece('ray-box')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Ray box up');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, MIRROR.id, 'configured rayAngle=45 mirrorTurn=0 .* step 4/8');
  await aimAtBox(page, aim, piece('ray-box'), 'switch-on');
  await expectDebug(page, 'Focus', pieceFor(page, piece('ray-box')));
  await expect(page.locator('.hud-prompt')).toContainText('Switch on the Ray box');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(
    page,
    MIRROR.id,
    'completed .* incidence=45.000 reflection=45.000 between=90.000',
    60_000,
  );
  await approach(page, aim, station.stand.x, station.stand.z);
  const panel = await openResults(
    page,
    aim,
    MIRROR.onApparatus(0.09, -0.021, -0.06),
    pieceFor(page, piece('disc')),
  );
  await expect(panel.locator('tr[data-result="reflection"] .measured')).toHaveText('45.000 °');
  // Looking away puts the results away (Esc would pause the game: it frees the mouse only for a
  // player whose pointer is captured, which Playwright's Escape does not release).
  await aim.at(roomMiddle(OPTICS));
  await expect(panel).toBeHidden();

  const tablet = await openTablet(page, aim, station, O_TABLET, roomMiddle(OPTICS));
  await expect(tabletPanel(page).locator('tr[data-result="reflection"] .measured')).toHaveText(
    '45.000 °',
  );
  await expect(tabletPanel(page).locator('tr[data-result="reflection"] .theory')).not.toBeEmpty();
  await closeTablet(page, aim, tablet, station);
  expect(errors).toEqual([]);
});

test('the converging lens by hand: object, lens f 0.15 m, screen; u 0.4 m; centred; lamp on; v', async ({
  page,
}) => {
  test.setTimeout(900_000);
  const station: HandStation = wingHand(
    LENS,
    LENS.onApparatus(0.4, -0.1, -0.08), // the rail's far end, clear of every rider
  );
  const piece = (name: string) => LENS.piece(`lens-${name}`);
  const lensAt = (u: number) => LENS.onApparatus(-0.5 + u, -0.025, 0);
  const errors = await continueFrom(
    page,
    labSave([LENS.boardStand.x, 0, LENS.boardStand.z], LENS.board),
  );
  const aim = new Aim(page);
  await aim.sync();
  await expectDebug(page, 'Room', OPTICS);
  await expectStation(page, LENS.id, 'idle focalLength=0.1 objectDistance=0.3 resolution=0.001');
  await readBoard(page, aim, LENS);
  // Phase N8d: the object slide and the screen go in one way round (reversible: shifted 3 mm off
  // their marks), the lens either way along the rail (symmetric): squared to the bench.
  for (const name of ['object', 'lens-f15', 'screen'] as const) {
    await fitSquare(page, aim, station, piece(name), LENS.frame.degrees, name === 'lens-f15');
  }
  // Still idle: u is a setting made by sliding the lens (its step, 'distance', gates RUN).
  await expectStation(page, LENS.id, 'idle focalLength=0.15 objectDistance=0.3');
  // The lens slid from 0.30 to 0.40 m (left button), its height screw turned down a full turn (G).
  await approach(page, aim, station.stand.x, station.stand.z);
  const from: Vec3 = [station.stand.x, EYE_HEIGHT, station.stand.z];
  await drag(page, aim, from, lensAt(0.3), lensAt(0.4), 'Drag the Lens');
  await expectStation(page, LENS.id, 'configured focalLength=0.15 objectDistance=0.4');
  await aimAtBox(page, aim, piece('lens-f15'), 'turn-down', { slide: 0.4 });
  await expectDebug(page, 'Focus', pieceFor(page, piece('lens-f15')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the');
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('g');
    await afterFrame(page);
  }
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not centred']);
  // E on the bench's lamp switch: the screen stops where the image is sharp, v = 0.24 m.
  await handsFree(page);
  await aimAtBox(page, aim, station.id, 'trigger');
  await expectDebug(page, 'Focus', station.id);
  await expect(page.locator('.hud-prompt')).toContainText('Switch on the lamp');
  await page.keyboard.press(await keyFor(page, 'Switch on the lamp'));
  await afterFrame(page);
  await expectStation(page, LENS.id, 'completed .* imageDistance=0.240', 60_000);
  await approach(page, aim, station.stand.x, station.stand.z);
  const panel = await openResults(
    page,
    aim,
    LENS.onApparatus(0, 0, 0),
    pieceFor(page, piece('screen')),
  );
  await expect(panel.locator('tr[data-result="screenDistance"] .measured')).toHaveText('0.240 m');
  // Looking away puts the results away (Esc would pause the game: it frees the mouse only for a
  // player whose pointer is captured, which Playwright's Escape does not release).
  await aim.at(roomMiddle(OPTICS));
  await expect(panel).toBeHidden();

  const tablet = await openTablet(page, aim, station, O_TABLET, roomMiddle(OPTICS));
  await expect(tabletPanel(page).locator('tr[data-result="screenDistance"] .measured')).toHaveText(
    '0.240 m',
  );
  await expect(
    tabletPanel(page).locator('tr[data-result="screenDistance"] .theory'),
  ).not.toBeEmpty();
  await closeTablet(page, aim, tablet, station);
  expect(errors).toEqual([]);
});

test("Young's double slit by hand: red laser, a 0.3 mm, screen to D 1.5 m, aligned; ten fringes", async ({
  page,
}) => {
  test.setTimeout(1_200_000);
  const station: HandStation = wingHand(
    YOUNG,
    YOUNG.onApparatus(0.85, -0.08, 0.1), // the rail's far end
  );
  const piece = (name: string) => YOUNG.piece(`young-${name}`);
  // The screen's panel 6 cm below the beam: its ruler lies flat across the face 4.5 cm above the
  // beam, 30 cm long, so a view from the stand down onto the beam's height meets the ruler first.
  const screenAt = (d: number) => YOUNG.onApparatus(-0.75 + d, 0.03 - 0.06, 0);
  const errors = await continueFrom(
    page,
    labSave([YOUNG.boardStand.x, 0, YOUNG.boardStand.z], YOUNG.board),
  );
  const aim = new Aim(page);
  await aim.sync();
  await expectDebug(page, 'Room', OPTICS);
  await expectStation(
    page,
    YOUNG.id,
    'idle wavelength=6.5e-7 slitSeparation=0.0003 screenDistance=1',
  );
  await readBoard(page, aim, YOUNG);
  // Phase N8d: the laser goes in one way round (reversible: backwards its beam leaves away from the
  // slits and the run is refused), the slit card and the screen either way along the rail
  // (symmetric), the ruler any way: squared to the rail first.
  for (const name of ['laser-red', 'slits-03', 'screen', 'ruler']) {
    await fitSquare(page, aim, station, piece(name), YOUNG.frame.degrees, name !== 'laser-red');
  }
  await approach(page, aim, station.stand.x, station.stand.z);
  const from: Vec3 = [station.stand.x, EYE_HEIGHT, station.stand.z];
  // The screen slid from 1.0 to 1.5 m (its ruler goes with it), the laser 2 mm onto the slits.
  await drag(page, aim, from, screenAt(1), screenAt(1.5), 'Drag the Screen');
  await expectStation(page, YOUNG.id, 'configured .* screenDistance=1.5');
  await dragAlong(
    page,
    aim,
    YOUNG.onApparatus(-0.85, 0.03, 0.002),
    YOUNG.frame.axis(0, 0, 1),
    -0.002,
    'Drag the Laser',
  );
  // Phase N8d: the slit card turned square to the beam: it starts 12° off, 1° a turn down (G).
  await turn(
    page,
    aim,
    YOUNG.onApparatus(-0.75, 0.05, 0.035),
    pieceFor(page, piece('slits-03')),
    'g',
    12,
  );
  // Aligned and squared: the steps up to D done (read, assemble, align, square, distance).
  await expectStation(page, YOUNG.id, 'configured .* step 5/8');
  // Switched on (E on the laser's power button): ten fringes are 10·λD/a = 32.5 mm.
  await aimAtBox(page, aim, piece('laser-red'), 'switch-on', { slide: 0 });
  await expectDebug(page, 'Focus', pieceFor(page, piece('laser-red')));
  await expect(page.locator('.hud-prompt')).toContainText('Switch on the Laser');
  await page.keyboard.press('e');
  await afterFrame(page);
  // Ten fringes are 10·λD/a = 32.5 mm (the card square, its turn in whole degrees: exactly), as the
  // debug line prints it, to 3 decimals.
  const TEN = (10 * 6.5e-7 * 1.5) / 0.0003;
  await expectStation(page, YOUNG.id, `completed .* tenFringes=${TEN.toFixed(3)} `, 60_000);
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not centred']);
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not square']);
  const ruler = YOUNG.onApparatus(-0.75 + 1.5 - 0.012, 0.03 + 0.045, 0);
  await approach(page, aim, station.stand.x, station.stand.z);
  const panel = await openResults(page, aim, ruler, pieceFor(page, piece('ruler')));
  await expect(panel.locator('tr[data-result="tenFringes"]')).toBeVisible();
  await expect(panel.locator('svg[data-graph]')).toHaveCount(0); // no light sensor fitted
  // Looking away puts the results away (Esc would pause the game: it frees the mouse only for a
  // player whose pointer is captured, which Playwright's Escape does not release).
  await aim.at(roomMiddle(OPTICS));
  await expect(panel).toBeHidden();

  const tablet = await openTablet(page, aim, station, O_TABLET, roomMiddle(OPTICS));
  await expect(tabletPanel(page).locator('tr[data-result="tenFringes"]')).toBeVisible();
  await expect(tabletPanel(page).locator('tr[data-result="tenFringes"] .theory')).not.toBeEmpty();
  await closeTablet(page, aim, tablet, station);
  expect(errors).toEqual([]);
});
