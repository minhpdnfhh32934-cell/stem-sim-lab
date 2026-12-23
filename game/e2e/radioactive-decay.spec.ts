import { expect, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  drag,
  fit,
  type HandStation,
  pieceFor,
  seatHeld,
  squareHeld,
  take,
  wingHand,
} from './byHand';
import { DECAY as RD } from './station';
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

// Phase N5-C in the real app: radioactive decay by hand at the Geiger counter's bench — a simulation
// — since N11 phase 2b (2026-12-15) at work on its own bench in the Magnetism & Nuclear room (its
// south wall) with its parts on shelf RD beside it. Continue from a save before its board, read it;
// fetch the GM tube (RD2) and the counter (RD1), the tongs and then the protactinium generator (RD3:
// the source's step waits for the tongs), the digital timer (RD1), fitting each aimed at the bench
// (its step decides where); count the background (three
// clicks down on the counter's knob: D5's adjustment); drag the tube to the 60 /s mark (left
// button); the timer left at 10 s; switch the counter on (F: RUN). After its 5 minutes (30 s of
// game time) the counter reads the fitted half-life, near protactinium-234m's 69.5 s. Reload and
// Continue: the assembly comes back fitted. No developer scene jump; software WebGL. Written blind
// (no Playwright on the shared machine): points are the counter bench's frame as it stands at work
// (e2e/station.ts), its item's mounts (decay-counter, turned with its bench: its +z faces the
// player). NOT RUN on its new bench.

const STATION_ID = RD.id;
const piece = (name: string) => RD.piece(`decay-${name}`);
const on = (x: number, y: number, z: number) => RD.onApparatus(x, y, z);
const AT_BENCH = RD.stand;
const FROM: Vec3 = [AT_BENCH.x, 0, AT_BENCH.z];
// The middle of the base's front edge: a view at it from the stand meets no other piece's place.
// Aimed at the front right corner, it met the timer's (which stands before that corner): "The
// Counter does not go there: that place takes the Digital timer" (GPU 2026-12-15).
const DECAY: HandStation = wingHand(RD, on(0, 0, 0.13));
/** The timer is fitted aimed at its own place, before the base's front right corner. */
const AT_TIMER: HandStation = wingHand(RD, on(0.23, 0, 0.13));
/** The bench's heading (°): the tube and the source are squared to it. */
const YAW = RD.frame.degrees;
const BOARD_FACE: Vec3 = RD.board;
/** The counter on its place, the timer before it, the tube on its slide at R0 (its mark). */
const COUNTER = on(0.14, 0.005, 0);
const TIMER = on(0.12, -0.01, 0.25);
const TUBE = (rate: number) => on(-0.035 - 0.001 * rate, 0.02, 0);

const SAVE = labSave([RD.boardStand.x, 0, RD.boardStand.z], BOARD_FACE);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test('radioactive decay by hand: assemble from shelf RD, background, R0 60 /s, Δt 10 s, count, reload', async ({
  page,
}) => {
  test.setTimeout(1_800_000); // five walks to the shelf beside the bench at SwiftShader's rate
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  // The save's view exactly, not the panel's whole degrees (sync): half a degree is 9 mm a metre
  // away, as much as the small parts aimed at here are wide.
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  await expectStation(page, 'idle halfLife=69.54 initialRate=40 countInterval=10 draw=1');
  await use(page, aim, BOARD_FACE, RD.boardId, 'Inspect');
  // 8 steps since the guide rewrite: the source has its own step, after the background.
  await expectStation(page, 'idle .* step 1/8');

  // 1. The tube and the counter; the tongs, then the source with them; the timer last, aimed at its
  // own place before the base's front right corner (fitted first, a view at the base from the stand
  // met the timer: Focus physics-lab/newton-timer, GPU 2026-12-04).
  // Phase N8d (NOT RUN): the tube and the source go on one way round only, squared to the bench
  // (its heading) before E; the counter and the timer either way.
  for (const name of ['tube', 'counter', 'tongs', 'source', 'timer']) {
    if (name === 'tube' || name === 'source' || name === 'counter') {
      const id = await take(page, aim, DECAY, piece(name));
      await squareHeld(page, id, YAW);
      await aim.at(DECAY.fitAt);
      await expectDebug(page, 'Focus', STATION_ID);
      await seatHeld(page, aim); // stepped in to fit it with both hands, then back
    } else {
      await fit(page, aim, name === 'timer' ? AT_TIMER : DECAY, piece(name));
    }
  }
  // Their finishing actions (E at each): the tube's lead into the counter, the timer's lead into
  // the counter; left out, nothing would be counted.
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z, 0.15);
  for (const [at, name] of [
    [COUNTER, 'counter'],
    [TIMER, 'timer'],
  ] as const) {
    await aim.at(at);
    await expectDebug(page, 'Focus', pieceFor(page, piece(name)));
    await expect(page.locator('.hud-prompt')).toContainText('Plug the');
    await page.keyboard.press('e');
    await afterFrame(page);
  }
  // Assembled (the timer plugged in): the background's step is next (then the source's, done).
  await expectStation(page, 'idle .* step 2/8');

  // 2. The background counted: the counter's knob clicked down three times (left button).
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z, 0.15);
  await aimAtBox(page, aim, piece('counter'), 'turn-down');
  await expectDebug(page, 'Focus', pieceFor(page, piece('counter')));
  for (let i = 0; i < 3; i++) {
    await page.mouse.down();
    await page.mouse.up();
    await afterFrame(page);
  }

  // 3. The tube dragged along its scale from the 40 /s mark to the 60 /s mark (nearer the source).
  await drag(page, aim, FROM, TUBE(40), TUBE(60), 'Drag the Geiger–Müller tube');
  await expectStation(page, 'configured halfLife=69.54 initialRate=60 countInterval=10');

  // 4. The counter switched on (G on its power switch; E reads results), the timer left at 10 s.
  await aimAtBox(page, aim, piece('counter'), 'switch-on');
  await expectDebug(page, 'Focus', pieceFor(page, piece('counter')));
  await expect(page.locator('.hud-prompt')).toContainText('Switch on the Counter');
  await page.keyboard.press('g');
  await afterFrame(page);
  await expectStation(page, '(running|completed) .* initialRate=60');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['BACKGROUND knob is not at 0']);
  await expectStation(page, 'completed', 240_000);

  // 5. E on the counter: the half-life fitted from the counts, near 69.5 s.
  const panel = await openResults(page, aim, COUNTER, pieceFor(page, piece('counter')));
  const half = parseFloat(
    (await panel.locator('tr[data-result="halfLifeSeen"] .measured').textContent()) ?? '',
  );
  expect(Math.abs(half - 69.54) / 69.54).toBeLessThan(0.25);
  expect(errors).toEqual([]);

  // 6. Reload and Continue: the pieces come back fitted, the counter off.
  await aim.at(RD.at(0, EYE_HEIGHT, 3)); // away from the bench, into the room
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured halfLife=69.54 initialRate=60 countInterval=10');
  expect(errors).toEqual([]);
});
