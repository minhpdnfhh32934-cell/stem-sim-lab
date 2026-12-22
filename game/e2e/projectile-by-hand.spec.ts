import { expect, type Page, test } from '@playwright/test';
import { drag, fitHeld, LAUNCHER_HAND as H, squareHeld, take, wingHand } from './byHand';
import { LAUNCHER } from './station';
import {
  Aim,
  approach,
  continueFrom,
  expectDebug,
  labSave,
  projectileTheory,
  shot,
  use,
  type Vec3,
} from './support';

// Phase N3 in the real app: the projectile launcher by hand (no desk), since Phase N11 on its
// launch pad in Kinematics with its parts on shelf PM behind it. Continue from a save before the
// launcher; the tape measure and the video camera (both on PM1) taken and fitted on the launcher
// (E aimed at it: the tape on its foot, the camera at its side); the speed knob dragged along its
// scale to v₀ = 6 m/s and the barrel dragged down to θ = 30° (left button held); a ball from the
// cart loaded; its cord pulled (E): RUN. The tape reads the range against theory (E on it); with
// the camera, the flight's graphs. g stays Earth's (the tablet's Simulation tab: tablet.spec). No
// developer scene jump. Points: the launcher's frame (e2e/station.ts, byHand's LAUNCHER_HAND; its
// item's muzzle, controls and mounts), and the stock's layout (stock.ts).

const STATION = LAUNCHER.id;
const piece = (name: string) => LAUNCHER.piece(`launcher-${name}`);
/** A point of the launcher's base, before its foot: aimed at to fit a held piece. */
const BASE: Vec3 = LAUNCHER.at(0, 0.15, 0.17);
const FROM_LAUNCHER: Vec3 = [H.stand.x, 0, H.stand.z];
const HAND = wingHand(LAUNCHER, BASE);
const V = 6;
const THETA = 30;
const THEORY = projectileTheory(V, THETA, 9.81);

/** A player before the launcher, facing it. */
const SAVE = labSave(FROM_LAUNCHER, BASE);

async function expectStation(page: Page, pattern: string) {
  await expectDebug(page, 'Station', `${STATION} ${pattern}`, 30_000);
}

/**
 * Phase N8d: the pieces fitted in detail — squared to the launcher first (seen from the launcher's
 * front, the hands hold a piece a quarter turn off it): the camera either way along it (turned
 * across it is refused: "turn it a quarter turn"), the tape the right way round (any other way it
 * goes on, but skewed: it reads R·cos 30°, `tapeSkew`).
 */
const SQUARED: Record<string, boolean> = { camera: true, tape: false };

async function fit(page: Page, aim: Aim, name: string) {
  const id = await take(page, aim, HAND, piece(name));
  const either = SQUARED[name];
  if (either !== undefined) await squareHeld(page, id, LAUNCHER.frame.degrees, either);
  await fitHeld(page, aim, BASE, STATION);
}

test('projectile by hand: the tape and the camera (PM1), v₀ and θ on the launcher, the cord pulled', async ({
  page,
}) => {
  test.setTimeout(600_000); // two trips to the shelf behind the launcher at a few fps
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  await aim.sync();
  await expectDebug(page, 'Room', LAUNCHER.room);
  await expectStation(page, 'idle velocity=8 angle=45 gravity=9.81 resolution=0.01 step 0/5');

  // 1. The tape on its foot, the camera at its side.
  await fit(page, aim, 'tape');
  await fit(page, aim, 'camera');

  // 2. The speed knob dragged from 8 to 6 m/s, the barrel from 45° down to 30°.
  await approach(page, aim, H.stand.x, H.stand.z, 0.15);
  await drag(page, aim, FROM_LAUNCHER, H.knob(8), H.knob(V), 'Drag the speed knob');
  await expectStation(page, `idle velocity=${V} angle=45 `);
  await drag(page, aim, FROM_LAUNCHER, H.barrel(45), H.barrel(THETA), 'Drag the barrel');
  await expectStation(page, `idle velocity=${V} angle=${THETA} `);
  await shot(page, 'projectile-by-hand-1-set');

  // 3. A ball from the cart, loaded; its cord pulled: RUN.
  await approach(page, aim, H.atCart.x, H.atCart.z);
  await use(page, aim, H.ball, LAUNCHER.piece('ball-2'), 'Grab');
  await approach(page, aim, H.atLoad.x, H.atLoad.z);
  await use(page, aim, H.launcher, STATION, 'Load into the launcher');
  await expectStation(page, `configured velocity=${V} angle=${THETA} `);
  await use(page, aim, H.launcher, STATION, 'Pull the cord');
  await expectStation(page, `completed .* range=${THEORY.range.toFixed(3)} `);

  // 4. The tape reads the range against theory; the camera's graphs are there.
  await approach(page, aim, H.stand.x, H.stand.z);
  await use(page, aim, H.tape, piece('tape'), 'Read the results');
  const panel = page.locator('.results-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('tr[data-result="range"] .measured')).toContainText(
    THEORY.range.toFixed(3),
  );
  await expect(panel.locator('tr[data-result="flight-time"] .measured')).toContainText(
    THEORY.time.toFixed(3),
  );
  await expect(panel.locator('svg[data-graph="trajectory"]')).toBeVisible();
  await shot(page, 'projectile-by-hand-2-results');
  expect(errors).toEqual([]);
});
