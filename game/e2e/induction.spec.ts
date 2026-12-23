import { expect, type Page, test } from '@playwright/test';
import {
  aimAtBox,
  drag,
  type HandStation,
  pieceFor,
  press,
  squareHeld,
  take,
  turn,
  wingHand,
} from './byHand';
import { INDUCTION as EI } from './station';
import {
  afterFrame,
  Aim,
  continueFrom,
  expectDebug,
  handsFree,
  labSave,
  menuContinue,
  openResults,
  use,
  type Vec3,
} from './support';

// Phase N4 in the real app: electromagnetic induction by hand, since N11 phase 2b (2026-12-15) at
// work on its own bench in the Magnetism & Nuclear room (its east wall) with its parts on shelf EI
// beside it. Continue from a save before its board (no developer jump), read it; fetch the levelling
// foot and the 800-turn coil (EI2), the magnet launcher, the magnet carriage and the bar magnet
// (EI3), the voltage sensor and the data logger (EI1), each fitted aimed at the track (its step
// decides where); turn the foot down until
// the track is level (F); turn the launcher's notch to 1 m/s (E); take hold of the carriage against
// the launcher and let go (RUN): the magnet passes through the coil. The data logger reads both
// peaks — opposite signs, each the size 3·μ0·m·N·v/(4·a²·(5/4)^(5/2)) written out here. Reload and
// Continue: the assembly comes back fitted. Written blind (no Playwright on the shared machine):
// points are the track's frame as it stands at work (e2e/station.ts), its item's mounts
// (induction-coil, turned with its bench: its +z faces the player). NOT RUN on its new bench.
//
// Phase N8d: the pieces are fitted in detail (InductionStation.test's `fit` and `finish`): each taken,
// aimed at its socket on the track and squared to it with the wheel — the coil and the carriage
// either way along (symmetric), the launcher the right way round (keyed) — then E; and two finishing
// presses on fitted pieces, E on the sensor (clip the leads right) and E on the logger (plug the
// sensor's lead into input 1), else the run would read nothing. The track is turned with its bench.

const STATION_ID = EI.id;
const piece = (name: string) => EI.piece(`induction-${name}`);
/** A point of the track's frame from its box's centre, as it stands at work. */
const onTrack = (x: number, y: number, z: number) => EI.onApparatus(x, y, z);
// The base behind the track, clear of every piece.
const STATION: HandStation = wingHand(EI, onTrack(-0.12, 0.03, -0.1));
const FROM: Vec3 = [EI.stand.x, 0, EI.stand.z];
const BOARD: Vec3 = EI.board;
const TRACK_YAW = EI.frame.degrees;
const SENSOR = onTrack(0.08, -0.0475, 0.19);
/** Each detailed piece's socket on the track (its mount's centre) and how it must be squared. */
const SOCKETS: Record<string, { at: Vec3; either?: boolean }> = {
  'coil-800': { at: onTrack(0, 0.02, 0), either: true },
  launcher: { at: onTrack(-0.285, -0.013, 0) },
  carriage: { at: onTrack(-0.25, -0.008, 0), either: true },
  // The sensor's and the logger's mounts stand off the track's front edge (z 0.19, 0.2: its box is
  // 0.15 deep each side), so aimed there nothing is met and E sets the piece down (GPU 2026-12-04):
  // aimed at the track, the step's own socket takes them.
  sensor: { at: STATION.fitAt },
  logger: { at: STATION.fitAt },
};
const FOOT = onTrack(-0.27, -0.0425, 0.17);
/** The carriage against the launcher (its slide's start, 25 cm before the coil's centre). */
const CARRIAGE = onTrack(-0.25, -0.008, 0.012);
const LOGGER = onTrack(0.2, -0.02, 0.24);
/** Written out here: μ0 (CODATA 2018), m = 1 A·m², a = 2 cm (the definition's), N = 800, v = 1 m/s. */
const PEAK = (3 * 1.25663706212e-6 * 1 * 800 * 1) / (4 * 0.02 * 0.02 * Math.pow(1.25, 2.5));

/** A piece taken, squared and aimed at its socket if it is fitted in detail, then fitted (E). */
async function fitPiece(page: Page, aim: Aim, name: string) {
  const id = await take(page, aim, STATION, piece(name));
  const socket = SOCKETS[name];
  if (socket) {
    await squareHeld(page, id, TRACK_YAW, socket.either ?? false);
    await aim.at(socket.at);
    await expect(page.locator('.hud-prompt')).toContainText('Fit the');
  }
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectDebug(page, 'Holding', '—');
  await handsFree(page); // fitted with both hands: they come back first
}

const SAVE = labSave([EI.boardStand.x, 0, EI.boardStand.z], BOARD);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test('induction by hand: assemble, level, 1 m/s, let the carriage go, read both peaks, reload', async ({
  page,
}) => {
  test.setTimeout(1_800_000); // seven walks to the shelf beside the bench at SwiftShader's rate
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  // The save's view exactly, not the panel's whole degrees (sync): half a degree is 9 mm a metre
  // away, as much as the small parts aimed at here are wide.
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  await expectStation(page, 'idle speed=0.5 turns=400 polarity=1 voltageResolution=0.001 step 0/7');
  await use(page, aim, BOARD, EI.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/7');

  // 1. The pieces, each fitted aimed at its socket (Phase N8d): the 800-turn coil sets N.
  for (const name of ['foot', 'coil-800', 'launcher', 'carriage', 'magnet', 'sensor', 'logger']) {
    await fitPiece(page, aim, name);
    // The finishing actions, E on the piece just fitted (the leads, the plug).
    if (name === 'sensor') {
      await press(
        page,
        aim,
        SENSOR,
        pieceFor(page, piece('sensor')),
        "Clip the sensor's red lead to the coil's red terminal",
      );
    }
    if (name === 'logger') {
      await press(
        page,
        aim,
        LOGGER,
        pieceFor(page, piece('logger')),
        "Plug the voltage sensor's lead into the logger's input 1",
      );
    }
  }
  await expectStation(page, 'configured speed=0.5 turns=800 polarity=1 .* step 2/7');

  // 2. The foot turned down to level (360° off, 90° a turn); the launcher's notch up to 1 m/s.
  await turn(page, aim, FOOT, pieceFor(page, piece('foot')), 'g', 4);
  await expectStation(page, 'configured .* step 3/7');
  await aimAtBox(page, aim, piece('launcher'), 'turn-up');
  await expectDebug(page, 'Focus', pieceFor(page, piece('launcher')));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, 'configured speed=1 turns=800 .* step 4/7');

  // 3. The carriage taken hold of against the launcher and let go: RUN, no notice.
  await drag(page, aim, FROM, CARRIAGE, null, 'Drag the Magnet carriage');
  await expectStation(page, '(running|completed)');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not level']);
  await expectStation(
    page,
    `completed .*firstPeak=${(-PEAK).toFixed(3)} secondPeak=${PEAK.toFixed(3)} peakEmf=${PEAK.toFixed(3)} step 5/7`,
    60_000,
  );

  // 4. E on the data logger: both peaks, of opposite signs (north pole first: − then +).
  const panel = await openResults(page, aim, LOGGER, pieceFor(page, piece('logger')));
  await expect(panel.locator('tr[data-result="peakEmf"] .measured')).toContainText(
    `${Number(PEAK.toPrecision(4))} V`,
  );
  await expect(panel.locator('tr[data-result="firstPeak"] .measured')).toContainText('−');
  await expect(panel.locator('svg[data-graph]').first()).toBeVisible(); // the logger's emf graphs
  await expectStation(page, 'completed .* step 6/7');
  expect(errors).toEqual([]);

  // 5. Reload and Continue: the pieces come back fitted, the settings as left, no run.
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured speed=1 turns=800 polarity=1');
  expect(errors).toEqual([]);
});
