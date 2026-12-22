import { expect, type Page, test } from '@playwright/test';
import type { Vec3 } from '../src/core/math';
import {
  afterFrame,
  Aim,
  continueFrom,
  expectDebug,
  gameFrame,
  labSave,
  lookAngles,
  position,
  SENSITIVITY,
  shot,
} from './support';
import { NEWTON, onTrack, TRACK } from './station';

// Apparatus parts slid by hand (Phú 2026-11-30, the air track first), on the air track assembled
// by hand (Phase N2): the left mouse button held on a fitted piece (no E), the view slides it along
// its mount and never off it; the part aimed at is outlined; flung into an end, it stops there with
// a clank and sparks. Gate B is a setting (x_B: it moves to the model's presets); the glider is
// drawn where the hand leaves it, and let go against the launcher it is RUN. The save is a player
// at the track's launcher end with the track assembled and adjusted (the configuration a save
// keeps: each piece's mount, slide and turn, the station's done steps), Continued into — no
// developer jump. Since Phase N11 the track stands at work on its own bench in Kinematics; its
// points are of its frame (e2e/station.ts `onTrack`).

/** By the launcher's end of the bench, against its front (0.3 m: the player's radius). */
const STAND: Vec3 = TRACK.at(-1.35, 0, 0.7);
/** Gate B's upper half (over the track's beam), the glider's body. */
const GATE_UP = 0.14;
/**
 * Gate B's near arm: since N8c the light gate is aimed at by its U (its arms 0.087 m either side
 * of the track, items.json aimBoxes). From the launcher's end the view runs along the track, and a
 * view at the gate's middle passes through the U's gap onto the bench.
 */
const GATE_ARM = 0.087;
const GLIDER_UP = 0.12;

const ID = NEWTON.id;
const piece = (name: string) => NEWTON.piece(`newton-${name}`);
/**
 * The track assembled by hand and adjusted, as a save keeps it (entity states): each piece out of
 * its cabinet's stock (Phase N2: `stock.out`), fitted where its mount says.
 */
const ASSEMBLED = {
  [ID]: {
    'param.hangingMass': 0,
    'param.gliderMass': 0.2,
    'param.gateB': 0.6,
    'param.timerResolution': 0.001,
    ...Object.fromEntries(
      [
        'foot',
        'blower',
        'hose',
        'glider',
        'pulley',
        'string',
        'gate-a',
        'gate-b',
        'gate-b-position',
        'timer',
      ].map((step) => [`setup.${step}`, true]),
    ),
  },
  [piece('foot')]: { mount: `${ID}/foot`, slide: 0, turn: 0, 'stock.out': true },
  [piece('blower')]: { mount: `${ID}/blower`, slide: 0, turn: 0, 'stock.out': true },
  [piece('hose')]: { mount: `${piece('blower')}/hose`, slide: 0, turn: 0, 'stock.out': true },
  [piece('glider')]: { mount: `${ID}/glider`, slide: 0, turn: 0, 'stock.out': true },
  [piece('pulley')]: { mount: `${ID}/pulley`, slide: 0, turn: 0, 'stock.out': true },
  [piece('string')]: { mount: `${piece('pulley')}/string`, slide: 0, turn: 0, 'stock.out': true },
  [piece('gate-a')]: { mount: `${ID}/gate-a`, slide: 0, turn: 0, 'stock.out': true },
  [piece('gate-b')]: { mount: `${ID}/gate-b`, slide: 0.6, turn: 0, 'stock.out': true },
  [piece('timer')]: { mount: `${ID}/timer`, slide: 0, turn: 0, 'stock.out': true },
};

/**
 * Turns the view to `point` with the button held: mouse deltas sent straight to the captured
 * pointer (Aim.to captures the mouse again, which pauses the game and would let the part go), in
 * one frame; then `settle` (two game frames, or one frame for a still taken at once).
 */
async function slideTo(page: Page, aim: Aim, point: Vec3, settle = 2) {
  const [yaw, pitch] = lookAngles(STAND, point);
  const dx = (aim.yaw - yaw) / SENSITIVITY;
  const dy = (aim.pitch - pitch) / SENSITIVITY;
  await page.evaluate(
    ({ x, y }) =>
      document.dispatchEvent(new MouseEvent('mousemove', { movementX: x, movementY: y })),
    { x: dx, y: dy },
  );
  aim.yaw = yaw;
  aim.pitch = pitch;
  if (settle < 2) return afterFrame(page);
  await gameFrame(page);
  await gameFrame(page);
}

test('drags gate B to a setting and the glider along its track, the left button held; let go against the launcher, RUN', async ({
  page,
}) => {
  const gate = onTrack(0.6, GATE_UP, GATE_ARM);
  // The track at work on its bench.
  const errors = await continueFrom(page, labSave(STAND, gate, ASSEMBLED));
  await page.waitForTimeout(300); // the 4 Hz debug text
  const here = await position(page);
  expect(Math.hypot(here[0] - STAND[0], here[2] - STAND[2])).toBeLessThan(0.05);
  const aim = new Aim(page);
  await aim.sync();
  await aim.at(gate, STAND);
  await expectDebug(page, 'Focus', piece('gate-b'));
  const prompt = page.locator('.hud-prompt');
  await expect(prompt).toContainText('Drag the Light gate B (hold the left mouse button)');
  await expectDebug(page, 'Station', String.raw`${ID} configured .*gateB=0\.6`);
  await shot(page, 'hand-slide-0-glow'); // the gate outlined while aimed at

  // The button held, the view to 0.38 m along: the gate follows to its nearest setting, 0.4 m.
  await page.mouse.down();
  await gameFrame(page);
  await slideTo(page, aim, onTrack(0.38, GATE_UP, GATE_ARM));
  await expectDebug(page, 'Station', String.raw`${ID} \w+ .*gateB=0\.4`);
  await shot(page, 'hand-slide-1-gate');
  await page.mouse.up();
  await gameFrame(page);

  // The glider, from the launcher to 0.7 m along (clear of gate B, now at 0.4 m).
  await aim.at(onTrack(0, GLIDER_UP), STAND);
  await expectDebug(page, 'Focus', piece('glider'));
  await expect(prompt).toContainText('Drag the Glider');
  await page.mouse.down();
  await gameFrame(page);
  await slideTo(page, aim, onTrack(0.7, GLIDER_UP));
  await shot(page, 'hand-slide-2-glider');
  // Flung past its far end (0.8 m) in one frame: it stops there; sparks where it struck.
  await page.keyboard.press('F3');
  await expect(page.locator('.debug')).toBeHidden();
  await slideTo(page, aim, onTrack(1.1, GLIDER_UP), 1);
  await page.screenshot({ path: 'test-results/hand-slide-3-hit.png' });
  await page.keyboard.press('F3');
  await expect(page.locator('.debug')).toBeVisible();
  // Let go off the launcher: it stays there, no run, and the hand is told why.
  await page.mouse.up();
  await gameFrame(page);
  await expect(page.locator('.hud-toast').last()).toContainText(
    'Draw the glider back to its start, then let go.',
  );
  await expectDebug(page, 'Station', `${ID} configured`);
  await aim.at(onTrack(0.8, GLIDER_UP), STAND);
  await expect(prompt).toContainText('Drag the Glider'); // it is there now, at the end

  // Back against the launcher and let go: RUN.
  await page.mouse.down();
  await gameFrame(page);
  await slideTo(page, aim, onTrack(-0.3, GLIDER_UP));
  await page.mouse.up();
  await gameFrame(page);
  await expectDebug(page, 'Station', `${ID} (running|completed)`);
  await expectDebug(page, 'Station', `${ID} completed`);
  expect(errors).toEqual([]);
});
