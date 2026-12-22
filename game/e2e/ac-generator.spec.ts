import { expect, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  dragAlong,
  type HandStation,
  pieceFor,
  press,
  squareHeld,
  take,
  wingHand,
} from './byHand';
import { GENERATOR as AG } from './station';
import {
  afterFrame,
  Aim,
  approach,
  continueFrom,
  expectDebug,
  labSave,
  menuContinue,
  openResults,
  use,
  type Vec3,
} from './support';

// Phase N4 in the real app: the AC generator by hand, since N11 phase 2b (2026-12-15) at work on its
// own bench in the Magnetism & Nuclear room (its south wall) with its parts on shelf AG beside it.
// Continue from a save before its board (no developer jump), read it; fetch the 0.5 T magnet pair
// and the tapped coil (AG2), the motor (AG3), the voltage sensor and the data logger (AG1), each
// fitted aimed at the base (its step decides where); slide the coil along the axle onto the centre between the poles (left button); turn its
// tap to 300 turns (E) and the motor's knob to 2 Hz (F), switch the motor on (E: RUN). After its
// three turns the data logger reads the peak emf N·B·A·ω and the rms E₀/√2, written out here with
// the definition's A = 100 cm². Reload and Continue: the assembly comes back fitted. Written blind
// (no Playwright on the shared machine): points are the base's frame as it stands at work
// (e2e/station.ts), its item's mounts (ac-generator, turned with its bench: its +z faces the
// player). NOT RUN on its new bench.
// Phase N8d: the magnet pair squared to the base the right way round (end for end it reverses the
// field), the coil slid along its vertical axle, and the finishing actions done (E each): the belt
// tightened with the motor's screw, the sensor's clips on the brushes, its plug in the logger.

const STATION_ID = AG.id;
const piece = (name: string) => AG.piece(`generator-${name}`);
/** A point of the base's frame from its box's centre, as it stands at work. */
const onBase = (x: number, y: number, z: number) => AG.onApparatus(x, y, z);
// Over the base's back right, clear of every piece.
const STATION: HandStation = wingHand(AG, onBase(0.2, 0.1, -0.1));
/** The base's heading (°): each piece is squared to it. */
const YAW = AG.frame.degrees;
const BOARD: Vec3 = AG.board;
/**
 * The coil on its vertical axle as fitted (12 mm above the centre) and at the centre: its front face
 * above the magnet pair (the pair, 6 cm deep, stands in front of the 3 cm coil at their middle; GPU
 * 2026-12-04: aimed there, E offered to take the pair off), 4.75 cm above the coil's middle.
 */
const COIL_OFF = onBase(0, -0.0245 + 0.012 + 0.0475, 0.014);
/** The voltage sensor on its mount (its clips at the brushes). */
const SENSOR = onBase(0.04, -0.1625, 0.2);
const MOTOR = onBase(-0.17, -0.105, -0.062);
const LOGGER = onBase(0.18, -0.15, 0.27);
/** Written out here: N = 300, B = 0.5 T, A = 0.01 m² (the definition's), f = 2 Hz. */
const E0 = 300 * 0.5 * 0.01 * 2 * Math.PI * 2;

const SAVE = labSave([AG.boardStand.x, 0, AG.boardStand.z], BOARD);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test('AC generator by hand: assemble, centre the coil, 300 turns at 2 Hz, motor on, read E₀, reload', async ({
  page,
}) => {
  test.setTimeout(1_800_000); // five walks to the shelf beside the bench at SwiftShader's rate
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(page, 'idle frequency=1 turns=200 field=0.2 step 0/7');
  await use(page, aim, BOARD, AG.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/7');

  // 1. The pieces, each fitted aimed at the base: the 0.5 T pair sets B.
  const magnets = await take(page, aim, STATION, piece('magnets-05'));
  await squareHeld(page, magnets, YAW); // the right way round: squared to the base
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectDebug(page, 'Holding', '—');
  // The others go in any way but sit as they were held: squared too, so this spec's points are on
  // them (GPU 2026-12-04: the coil a quarter turn off, edge on, its drag met the magnet pair).
  for (const name of ['coil', 'motor', 'sensor', 'logger']) {
    const id = await take(page, aim, STATION, piece(name));
    await squareHeld(page, id, YAW);
    await aim.at(STATION.fitAt);
    await page.keyboard.press('e');
    await afterFrame(page);
    await expectDebug(page, 'Holding', '—');
  }
  await expectStation(page, 'configured frequency=1 turns=200 field=0.5 step 2/7');
  // Phase N8d: the finishing actions (undone, the run would go wrong).
  await press(page, aim, MOTOR, pieceFor(page, piece('motor')), 'Tighten the belt');
  await press(page, aim, SENSOR, pieceFor(page, piece('sensor')), 'Clip the red lead to the upper');
  await press(page, aim, LOGGER, pieceFor(page, piece('logger')), 'Plug the voltage sensor');

  // 2. The coil slid 12 mm along the axle onto the centre between the poles.
  // Slid by the whole-pixel view move worked out for it (dragAlong): its step is checked to ±2 mm and a pixel of the view moves the coil millimetres here.
  await approach(page, aim, STATION.stand.x, STATION.stand.z, 0.15);
  await dragAlong(page, aim, COIL_OFF, [0, 1, 0], -0.012, 'Drag the Coil');
  await expectStation(page, 'configured .* step 3/7');

  // 3. The coil's tap up to 300 turns (E twice); the motor's knob up to 2 Hz (E twice: E raises, G lowers).
  await aimAtBox(page, aim, piece('coil'), 'turn-up', { slide: 0 });
  await expectDebug(page, 'Focus', pieceFor(page, piece('coil')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the');
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('e');
    await afterFrame(page);
  }
  await expectStation(page, 'configured frequency=1 turns=300 field=0.5');
  await aimAtBox(page, aim, piece('motor'), 'turn-up');
  await expectDebug(page, 'Focus', pieceFor(page, piece('motor')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the');
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('e');
    await afterFrame(page);
  }
  await expectStation(page, 'configured frequency=2 turns=300 field=0.5');

  // 4. The motor's own switch (E): RUN, no notice; three turns in 1.5 s.
  await aimAtBox(page, aim, piece('motor'), 'switch-on');
  await expectDebug(page, 'Focus', pieceFor(page, piece('motor')));
  await expect(page.locator('.hud-prompt')).toContainText('Switch on the');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, '(running|completed) frequency=2');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not centred']);
  await expectStation(
    page,
    // The peak is the largest sample of the run's own step: 2 mV under the analytic E0.
    `completed .* peak=(?:${E0.toFixed(3)}|${(E0 - 0.002).toFixed(3)}) rms=${(E0 / Math.SQRT2).toFixed(3)} linkage=1.500 step 4/7`,
    60_000,
  );

  // 5. E on the data logger: the peak and the rms emf, its graphs.
  const panel = await openResults(page, aim, LOGGER, pieceFor(page, piece('logger')));
  await expect(panel.locator('tr[data-result="rms"] .measured')).toContainText(
    `${(E0 / Math.SQRT2).toFixed(3)} V`,
  );
  await expect(panel.locator('svg[data-graph]').first()).toBeVisible();
  await expectStation(page, 'completed .* step 6/7'); // the knob was turned before the run
  expect(errors).toEqual([]);

  // 6. Reload and Continue: the pieces come back fitted, the motor off, no run.
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured frequency=2 turns=300 field=0.5');
  expect(errors).toEqual([]);
});
