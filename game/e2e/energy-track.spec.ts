import { expect, type Page, test } from '@playwright/test';
import {
  drag,
  dragAlong,
  fit,
  type HandStation,
  onApparatus,
  pieceFor,
  squareHeld,
  take,
  wingHand,
} from './byHand';
import { ENERGY_TRACK as EN } from './station';
import {
  afterFrame,
  approach,
  Aim,
  continueFrom,
  expectDebug,
  labSave,
  menuContinue,
  openResults,
  use,
  type Vec3,
} from './support';

// The energy track by hand (Phase N3), since N11 phase 2b (2026-12-15) at work on its own bench in
// the Energy & Momentum room with its parts on shelf ME beside it, in the real app: Continue from a
// save in front of its board (no developer jump), read it; then each piece fetched from shelf ME
// (ME2: the cart; ME3: a 0.25 kg bar; ME1: light gates A and B, the timer), carried to the track
// and fitted (E aimed at the track's base); each gate dragged onto its mark (they start 15 mm off:
// adjustments); the cart dragged up the near ramp to h = 0.25 m with the left button and let go
// (RUN); the timer read: Eₚ = m·g·h and √(2gh) written out here; reload: the assembly comes back.
// Written blind (NOT RUN in phase 2b: the lead's e2e lane runs it): the points come from the
// station's frame (e2e/station.ts) and the unit test that works the same steps
// (MechanicalEnergyStation.test.ts).

const TRACK = {
  position: EN.apparatus.position,
  rotationY: EN.apparatus.rotationY,
  item: 'energy-track',
};
const piece = (name: string) => EN.piece(`energy-${name}`);
const STATION: HandStation = wingHand(EN, onApparatus(TRACK, [0.7, 0.025, 0.05]));
const FROM: Vec3 = [STATION.stand.x, 0, STATION.stand.z];
/** The track's heading (°): square to its bench. */
const TRACK_YAW = EN.frame.degrees;
/** The track's +x (towards its far ramp) in the world: the way a gate is dragged along it. */
const ALONG = EN.frame.axis(1, 0, 0);
/** Pieces fitted in detail (Phase N8d): squared to the track before they go on. */
const SQUARED: Record<string, true> = { cart: true, 'gate-a': true, 'gate-b': true };
const BOARD: Vec3 = EN.board;
const GATE_B_X = 0.334308;
/**
 * A gate's near arm, the middle of its face towards the stand (aim box: 50 × 110 × 26 mm, 87 mm off
 * the gate's middle). Aimed at the middle of the gate, the view grazed the near arm's top: a
 * millimetre's drift or whole-pixel aim later, it passed through the U onto the ramp under it, the
 * track hid the gate and no prompt came (GPU 2026-12-12).
 */
const gate = (x: number) => onApparatus(TRACK, [x, 0.075, 0.095]);
/** Whether the station has reached `step` of its guide (a gate on its mark moves it on). */
const reached = (page: Page, step: number) => async () => {
  const text = await page.locator('.debug-text').innerText();
  const at = new RegExp(`Station:\\s+${EN.id} .* step (\\d+)/\\d+`).exec(text);
  return at !== null && Number(at[1]) >= step;
};
/** The cart at release height h on the near ramp (its mount's line: 2 m along it a metre up). */
/**
 * The cart's front face at h, 4 cm towards its up-ramp end and 2 cm down from its middle: clear of
 * the steel bar on its bar-1 mount (aimed at the middle, the view took the bar inside the cart's box:
 * E offered to take it off; GPU 2026-12-04).
 */
const cart = (h: number) =>
  onApparatus(TRACK, [-0.215385 - 1.7320508 * h - 0.04, 0.050981 + h - 0.02, 0.049]);
const TIMER = onApparatus(TRACK, [-0.22, 0.04, 0.105]);

// Written out here: m = 0.5 kg (the cart and one bar), h = 0.25 m.
const G = 9.81;
const START_ENERGY = 0.5 * G * 0.25;
const IDEAL_SPEED = Math.sqrt(2 * G * 0.25);

/** A player before the energy track's board (the track at work on its bench below it). */
const SAVE = labSave([EN.boardStand.x, 0, EN.boardStand.z], BOARD);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expect(page.locator('.debug-text')).toContainText(
    new RegExp(`Station:\\s+${EN.id} ${pattern}`),
    { timeout },
  );
}

test('energy track by hand: fetch and fit, gates on their marks, draw the cart to h, let go, read the timer, reload', async ({
  page,
}) => {
  test.setTimeout(1_800_000); // five walks to the shelf and back at SwiftShader's few frames a second
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  // The save's view exactly, not the panel's whole degrees (sync).
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  await expectStation(
    page,
    'idle releaseHeight=0.2 mass=0.5 sailArea=0 timerResolution=0.001 step 0/9',
  );

  // 1. The board over the track.
  await use(page, aim, BOARD, EN.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/9');

  // 2. The cart (0.25 kg), a bar (0.25 kg more), both gates and the timer, fitted in order.
  for (const name of ['cart', 'bar-1', 'gate-a', 'gate-b', 'timer']) {
    if (name in SQUARED) {
      // Phase N8d: the cart and the gates are squared to the track (either way along it) first.
      await take(page, aim, STATION, piece(name));
      await squareHeld(page, piece(name), TRACK_YAW, true);
      await aim.at(STATION.fitAt);
      await page.keyboard.press('e');
      await afterFrame(page);
      await expectDebug(page, 'Holding', '—');
    } else {
      await fit(page, aim, STATION, piece(name));
    }
  }
  // Phase N8d: both gates' leads plugged into the timer, each into its own socket (E at it).
  await approach(page, aim, STATION.stand.x, STATION.stand.z);
  await aim.at(TIMER);
  for (const lead of ['gate A', 'gate B']) {
    await expect(page.locator('.hud-prompt')).toContainText(`Plug ${lead}'s lead`);
    await page.keyboard.press('e');
    await afterFrame(page);
  }
  await expectStation(page, 'configured releaseHeight=0.2 mass=0.5 .* step 2/9');

  // 3. Each gate dragged onto its mark (A starts 15 mm past it, B 15 mm short).
  // By the whole-pixel view move worked out for 15 mm along the track (dragAlong, along its +x in
  // the world): aimed at a mark, a pixel moves a gate millimetres (GPU ni-r1b: gate B off its
  // ±3 mm).
  await dragAlong(page, aim, gate(0.015), ALONG, -0.015, 'Drag the Light gate A');
  await dragAlong(
    page,
    aim,
    gate(GATE_B_X - 0.015),
    ALONG,
    0.015,
    'Drag the Light gate B',
    reached(page, 4),
  );
  await expectStation(page, 'configured .* step 4/9');

  // 4. The cart dragged up the near ramp to h = 0.25 m and let go: RUN, no notice.
  await drag(page, aim, FROM, cart(0.2), cart(0.25), 'Drag the Cart');
  await expectStation(page, '(running|completed)');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['off its mark']);
  await expectStation(
    page,
    `completed releaseHeight=0.25 mass=0.5 .*startEnergy=${START_ENERGY.toFixed(3)} .*idealSpeedA=${IDEAL_SPEED.toFixed(3)} .* step 6/9`,
    60_000,
  );

  // 5. The timer: Eₚ beside its theory, Eₖ at gate A under it; no graphs without the sensor.
  const panel = await openResults(page, aim, TIMER, pieceFor(page, piece('timer')));
  const result = (id: string) => panel.locator(`tr[data-result="${id}"]`);
  await expect(result('startEnergy').locator('.measured')).toContainText(START_ENERGY.toFixed(3));
  await expect(result('kineticA')).toBeVisible();
  await expect(panel.locator('svg[data-graph]')).toHaveCount(0);
  await expectStation(page, 'completed .* step 7/9');

  // 6. Steady the cart (RESET): it waits at its release height again.
  await use(page, aim, cart(0.25), pieceFor(page, piece('cart')), 'Steady the Energy-track cart');
  // Next the sail (an `adjusted` step after the run): starting a run ticks only the settings before
  // it, so the counter waits there.
  await expectStation(page, 'configured .* step 8/9');
  expect(errors).toEqual([]);

  // 7. Reload and Continue: the pieces come back fitted, the height as drawn, no run.
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured releaseHeight=0.25 mass=0.5 sailArea=0 ');
  expect(errors).toEqual([]);
});
