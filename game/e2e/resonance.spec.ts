import { expect, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  dragAlong,
  fit,
  type HandStation,
  pieceFor,
  press,
  squareHeld,
  take,
  wingHand,
} from './byHand';
import { RESONANCE } from './station';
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

// Phase N3 in the real app: resonance by hand at its bench in the tall-rig corner (its desk, dials,
// buttons, display and monitor gone). Continue from a save before its board, read it; fetch the
// vibration generator and the signal generator (F1, the hall's east wall), the spring with its
// 250 g mass and the small damping card (F1 too) and the scale (A2), fitting each aimed at the stand
// (its step decides where); slide the scale onto its zero at the mass at rest (left button); turn
// the signal generator's knob to 2.0 Hz (F) and switch it on (E: RUN). After its 20 s the scale
// reads A and A/a — at the spring's own 2 Hz with ζ = 0.05, A/a near 1/(2ζ) = 10. Reload and
// Continue: the assembly comes back fitted. No developer scene jump; software WebGL. Written blind
// (no Playwright on the shared machine): the shelves' points are the stock's own layout, the rig's
// its item's mounts (resonance-rig, then turned π: its +x was the world's −x). N11 phase 3
// (2026-12-15): at work on its own bench on the north wall of the Oscillations & Waves room
// (e2e/station.ts `RESONANCE`; its local +z towards the player, as before), its pieces on shelf RS
// beside it (RS2, RS3, RS1) instead of the hall's cabinets.

const STATION_ID = RESONANCE.id;
const piece = (name: string) => RESONANCE.piece(`resonance-${name}`);
/** A point of the rig from its box centre (its own x, y up, z towards the player), at work. */
const onRig = (x: number, y: number, z: number): Vec3 => RESONANCE.onApparatus(x, y, z);
/** Before the rig's bench. */
const AT_RIG = RESONANCE.stand;
// The stand's rod, low, clear of every piece.
const RIG_STATION: HandStation = wingHand(RESONANCE, onRig(-0.17, -0.25, -0.08));
const BOARD_FACE = RESONANCE.board;
/** The scale on its mount (2 cm off its zero until slid), the signal generator on the bench. */
const SCALE = onRig(0.09, -0.015, 0);
const GENERATOR = onRig(0.12, -0.4, 0.22);
const SCALE_READ: Vec3 = [SCALE[0], SCALE[1] - 0.1, SCALE[2]];

const SAVE = labSave([RESONANCE.boardStand.x, 0, RESONANCE.boardStand.z], BOARD_FACE);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test('resonance by hand: assemble, zero the scale, turn to 2 Hz, switch on, read A, reload', async ({
  page,
}) => {
  test.setTimeout(1_800_000); // five walks to its shelf at SwiftShader's frame rate
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  // The save's view exactly, not the panel's whole degrees (sync): half a degree is 9 mm a metre
  // away, as much as the small parts aimed at here are wide.
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  await expectStation(
    page,
    'idle driveFrequency=1.5 dampingRatio=0.1 rulerResolution=0.001 step 0/7',
  );
  await use(page, aim, BOARD_FACE, RESONANCE.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/7');

  // 1. The pieces, each fitted aimed at the stand: the small card sets ζ = 0.05 from its label.
  // Phase N8d: the vibrator, the generator and the scale go in any way but sit as they were held:
  // squared to the rig (its heading: 0° on its bench in Waves) first, so the points here are on them.
  for (const name of ['vibrator', 'spring', 'card-small', 'generator', 'scale']) {
    if (name === 'spring' || name === 'card-small') {
      await fit(page, aim, RIG_STATION, piece(name));
      continue;
    }
    const id = await take(page, aim, RIG_STATION, piece(name));
    await squareHeld(page, id, RESONANCE.frame.degrees);
    await aim.at(RIG_STATION.fitAt);
    await page.keyboard.press('e');
    await afterFrame(page);
    await expectDebug(page, 'Holding', '—');
  }
  // Phase N8d: the vibration generator's lead plugged into the signal generator's OUT (E).
  await approach(page, aim, AT_RIG.x, AT_RIG.z);
  await press(page, aim, GENERATOR, piece('generator'), "Plug the vibration generator's lead");
  await expectStation(page, 'configured driveFrequency=1.5 dampingRatio=0.05 .* step 2/7');

  // 2. The scale slid 2 cm down onto its zero, at the mass at rest.
  await approach(page, aim, AT_RIG.x, AT_RIG.z);
  // Slid by the whole-pixel view move worked out for it (dragAlong): its step is checked to ±1 mm and a pixel of the view moves the scale millimetres here.
  await dragAlong(
    page,
    aim,
    [SCALE[0], SCALE[1] + 0.02, SCALE[2]],
    [0, 1, 0],
    -0.02,
    'Drag the Scale',
  );
  await expectStation(page, 'configured .* step 3/7');

  // 3. The knob turned up to 2.0 Hz (1.5 → 1.8 → 1.9 → 2.0; E on the knob), then its rocker switched on (E).
  await aimAtBox(page, aim, piece('generator'), 'turn-up');
  await expectDebug(page, 'Focus', pieceFor(page, piece('generator')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Signal generator up');
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('e');
    await afterFrame(page);
  }
  await expectStation(page, 'configured driveFrequency=2 dampingRatio=0.05 .* step 4/7');
  await aimAtBox(page, aim, piece('generator'), 'switch-on');
  await expectDebug(page, 'Focus', pieceFor(page, piece('generator')));
  await expect(page.locator('.hud-prompt')).toContainText('Switch on the Signal generator');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, '(running|completed) driveFrequency=2');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not zeroed']);
  await expectStation(page, 'completed .* step 5/7', 180_000);

  // 4. E on the scale: A and A/a, near the theory's steady 10 at resonance.
  const panel = await openResults(page, aim, SCALE_READ, piece('scale'));
  const ratio = parseFloat(
    (await panel.locator('tr[data-result="amplitudeRatio"] .measured').textContent()) ?? '',
  );
  expect(Math.abs(ratio - 10)).toBeLessThan(0.5);
  await expect(panel.locator('svg[data-graph]')).toHaveCount(0); // no motion sensor fitted
  await expectStation(page, 'completed .* step 6/7');
  expect(errors).toEqual([]);

  // 5. Reload and Continue: the pieces come back fitted, the generator off, no run.
  await aim.at(RESONANCE.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured driveFrequency=2 dampingRatio=0.05');
  expect(errors).toEqual([]);
});
