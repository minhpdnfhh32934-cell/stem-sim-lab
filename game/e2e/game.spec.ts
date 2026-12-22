import { expect, type Page, test } from '@playwright/test';
import {
  Aim,
  approach,
  captureAt,
  expectOneGameCanvas,
  doorsClosed,
  newGame,
  shot,
  use,
  type Vec3,
  walkThrough,
  walkUntil,
  menuNewGame,
  openSolo,
  closePlay,
} from './support';
import { K_DOOR, K_TEACHER } from './station';

// End-to-end smoke test of the real app in a real browser (WebGL renderer, DOM input,
// localStorage saves). The debug panel (dev build) exposes the state being asserted.

const debugLine = (page: Page, label: string) =>
  page.locator('.debug-text').filter({ hasText: new RegExp(`${label}:\\s+`) });

async function expectDebug(page: Page, label: string, value: string) {
  await expect(page.locator('.debug-text')).toContainText(new RegExp(`${label}:\\s+${value}`), {
    timeout: 10_000,
  });
}

test('boot → new game → walk → interact with a door → save → continue', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'SIMLAB' })).toBeVisible();
  await expectOneGameCanvas(page);
  await expectDebug(page, 'Phase', 'menu');
  // The menu runs without the physics engine until the player uses it: Rapier is fetched for the
  // first world scene, or ahead from the menu after the first pointer or key (platform/worldAhead.ts,
  // 2026-12-13, N11 loading), never by a page nobody touches.
  await expectDebug(page, 'Physics', String.raw`idle \(Rapier not loaded\)`);
  await openSolo(page);
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled();
  await closePlay(page);

  // The character page: the menu's row opens it, '›' calls the next of the cast by seat (Tuấn:
  // Khoa sits 6th and Tuấn 7th since the character select of 7d0fdfa), Choose.
  await page.getByRole('button', { name: /Choose your character/ }).click();
  await expect(page.locator('.char-page[data-ready="true"]')).toBeVisible();
  await page.getByRole('button', { name: 'Next character' }).click();
  await expect(page.locator('.char-name')).toHaveText('Tuấn');
  await page.getByRole('button', { name: 'Choose', exact: true }).click();
  await expect(page.locator('.menu-character-name')).toHaveText('Tuấn');
  await expectOneGameCanvas(page); // the page's own canvas freed
  await menuNewGame(page);
  await expectDebug(page, 'Scene', 'preparation-room');
  await expectDebug(page, 'Phase', 'playing');
  await expectDebug(page, 'Character', 'scientist-tuan');
  await expectDebug(page, 'Physics', 'ready · bodies ');
  await expect(page.locator('.hud-toast').first()).toHaveText('Preparation Room');
  await page.screenshot({ path: 'test-results/preparation-room.png' });

  // Turn right 90° to face the Teacher Room door in the east wall (0.0025 rad per pixel), walk
  // until it is under the crosshair, then use it. (The door to the hub is held shut by the
  // cleanroom entry procedure; preparation.spec.ts covers it.) New game captured the mouse
  // already: free it first, so moving to the click point turns nothing, wherever the button was.
  await page.evaluate(() => document.exitPointerLock());
  await expect.poll(() => page.evaluate(() => document.pointerLockElement)).toBeNull();
  await captureAt(page, { x: 640, y: 360 });
  await page.mouse.move(640, 360);
  await page.mouse.move(640 + 628, 360, { steps: 20 });
  await expectDebug(page, 'Look', 'yaw -(89|90|91)°');
  await page.keyboard.down('w');
  await expectDebug(page, 'Focus', 'preparation-room/door-teacher');
  await page.keyboard.up('w');
  await expect(page.locator('.hud-prompt')).toContainText('Go to Teacher Room');
  await page.screenshot({ path: 'test-results/door-focused.png' });
  // It slides open; the player walks through into the Teacher Room, and the door closes behind.
  const to = { label: 'Go to Teacher Room', to: 'teacher-room', done: (p: Vec3) => p[0] > -0.3 };
  await walkThrough(page, to);
  await doorsClosed(page, 'teacher-room');
  await expectDebug(page, 'Entities', '36'); // the board lamp joined its whiteboard in f8586e5
  await page.screenshot({ path: 'test-results/teacher-room.png' });

  // Developer scene jump tool. The game holds pointer lock while playing; release it like a
  // player pressing Esc before clicking UI.
  const locked = await page.evaluate(() => document.pointerLockElement !== null);
  test.info().annotations.push({ type: 'pointer-lock', description: String(locked) });
  await page.evaluate(() => document.exitPointerLock());
  await page.getByLabel('Scene to load').selectOption('physics-lab');
  await page.getByRole('button', { name: 'Load scene' }).click();
  await expectDebug(page, 'Scene', 'physics-lab');
  await page.screenshot({ path: 'test-results/physics-lab.png' });

  // The autosave survives a reload and Continue restores it.
  await page.reload();
  await openSolo(page);
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expectDebug(page, 'Scene', 'physics-lab');
  await expectDebug(page, 'Character', 'scientist-tuan');

  await expect(debugLine(page, 'Systems')).not.toContainText('[failed]');
  expect(errors).toEqual([]);
});

/** The Physics scene's bodies and colliders as the debug panel counts them after load. */
// With Dynamics (N11 Phase 2a, 2026-12-14), Energy & Momentum, Optics, Matter, Magnetism & Nuclear
// (2b) and Waves (3).
const WING_PHYSICS = 'bodies 217 · colliders 813';

test('physics: bench blocks the player, the steel ball rests on it, scene changes do not leak', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await menuNewGame(page);
  await expectDebug(page, 'Phase', 'playing');
  await page.evaluate(() => document.exitPointerLock());
  const jump = async (sceneId: string) => {
    await page.getByLabel('Scene to load').selectOption(sceneId);
    await page.getByRole('button', { name: 'Load scene' }).click();
    await expectDebug(page, 'Scene', sceneId);
  };
  await jump('physics-lab');

  // Spawn (x = −4, z = 0, in the gallery) faces +X; Kinematics' demonstration bench (Phase N11,
  // a free-standing lab-bench 2 × 0.8 m in its teacher's area) is reached through Kinematics' door:
  // east along the gallery, strafe left (−Z) through the door, back west along the teacher's side of
  // the bench past the steel ball, then strafe left (−Z) into the bench (closed loops: a timed hold
  // falls short at a software frame rate), whose back face is 0.4 m from its centre line: the
  // capsule (r = 0.3 m + 0.01 m skin) must stop 0.71 m from it.
  const bench = K_TEACHER.demoBench;
  const inside = bench.floor(-0.4, -1.6);
  const against = bench.floor(-0.4, -0.71);
  await walkUntil(page, 'w', ([x]) => x >= K_DOOR.centre.x - 0.1);
  await walkUntil(page, 'a', ([, , z]) => z <= inside.z);
  await walkUntil(page, 's', ([x]) => x <= against.x);
  const stopped = async () => {
    const p = /Position:\s+(-?[\d.]+), (-?[\d.]+), (-?[\d.]+) m/.exec(
      await page.locator('.debug-text').innerText(),
    );
    return Math.abs(Number(p?.[3]) - against.z);
  };
  await page.keyboard.down('a');
  await page.waitForTimeout(3000);
  await expect.poll(stopped).toBeLessThan(0.025);
  await page.waitForTimeout(1500); // still holding: no creeping through
  await page.keyboard.up('a');
  expect(await stopped()).toBeLessThan(0.025);
  await expectDebug(page, 'Room', 'phys-kinematics  grounded');
  // The steel ball is placed 0.5 m above the bench top (centre 1.4 m). It must fall, land on the
  // bench (centre at 0.90 + 0.04 = 0.94 m, not the floor at 0.04 m) and go to sleep where it was
  // placed. Read from beside the bench: the debug panel lists the four nearest dynamic bodies, its
  // line carrying the body's heading (N7a).
  await expect(page.locator('.debug-text')).toContainText(
    /phys-kinematics\/steel-ball\s+-(2\.99|3\.00)\d, 0\.9(3[89]|4[0-2]), -4\.(59|60)\d m\s+0\.00 m\/s\s+yaw -?\d+°\s+asleep/,
    { timeout: 10_000 },
  );
  // Turn to face the bench (−Z) and look down a little, for a visual record of ball and bench.
  await captureAt(page, { x: 640, y: 360 });
  await page.mouse.move(640, 360);
  await page.mouse.move(640 - 628, 360 + 120, { steps: 20 });
  await expectDebug(page, 'Look', 'yaw -?[0-3]°');
  await page.screenshot({ path: 'test-results/physics-bench.png' });
  await page.evaluate(() => document.exitPointerLock());

  // The Physics wing (Phase N11: the gallery, Kinematics, Electricity, the field booth) as the debug
  // panel counts it after load (the old hall's: 141 bodies, 293 colliders).
  await expectDebug(page, 'Physics', `ready · ${WING_PHYSICS}`);
  for (let i = 0; i < 2; i++) {
    await jump('simlab-hub'); // room (14 slabs: its 4 doorways) + 4 doors + 34 fittings + player
    // + the teacher's capsule (Phase Y: a body and a collider for each person living in the hub).
    await expectDebug(page, 'Physics', 'ready · bodies 41 · colliders 54');
    await jump('physics-lab');
    await expectDebug(page, 'Physics', `ready · ${WING_PHYSICS}`);
  }
  await expect(debugLine(page, 'Systems')).not.toContainText('[failed]');
  expect(errors).toEqual([]);
});

// The Teacher Room (x −2.5 … 2.5, z −2.5 … 2.5) and its bathroom (x −2.5 … −0.5, z 2.75 … 4.75)
// are one scene joined by a 1 m × 2.1 m doorway in the wall between them, centred on x = −1.5.
test('teacher room: through the doorway to the bathroom, its fixtures, and back', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = await newGame(page);
  const aim = new Aim(page);
  const toast = page.locator('.hud-toast');
  const wc: Vec3 = [-2.1, 0.5, 4.1]; // the toilet's front (north) face
  const sink: Vec3 = [-0.85, 0.6, 3.9]; // the sink's front (west) face

  // Into the Teacher Room through its door, as a player does.
  await aim.at([2.95, 1.05, 1]);
  await page.keyboard.down('w');
  await expectDebug(page, 'Focus', 'preparation-room/door-teacher');
  await page.keyboard.up('w');
  await walkThrough(page, {
    label: 'Go to Teacher Room',
    to: 'teacher-room',
    done: (p) => p[0] > -0.3,
  });
  await doorsClosed(page, 'teacher-room');
  // 36 placed objects, 18 in each room of the scene: the board lamp joined the Teacher Room's
  // whiteboard in f8586e5 (35 before it).
  await expectDebug(page, 'Entities', String.raw`36\s+interactables: 9`);
  await expectDebug(page, 'Room', 'teacher-room  grounded');

  // UX3.1: the washroom has a door, hinged on the west jamb, opening out into the Teacher Room.
  // Opened from beside it (clear of its swing), then aimed at where its leaf now stands.
  await aim.sync();
  await approach(page, aim, -0.6, 1.6, 0.2);
  await use(page, aim, [-1.3, 1.05, 2.45], 'teacher-room/door', 'Open');
  await page.waitForTimeout(1200); // its 1 s swing
  await aim.at([-2.02, 1.1, 1.92]); // the open leaf, along the west jamb
  await expectDebug(page, 'Focus', 'teacher-room/door');
  await expect(page.locator('.hud-prompt')).toContainText('Close');

  // Line up in front of the doorway, look through it, then walk in.
  await approach(page, aim, -1.5, 1.9, 0.2);
  await aim.at([-1.5, 1.2, 4.75]); // the bathroom's far wall, through the doorway
  await shot(page, 'teacher-bathroom-doorway');
  await approach(page, aim, -1.5, 3.1, 0.2);
  await expectDebug(page, 'Room', 'teacher-bathroom  grounded');
  await expect(toast.last()).toHaveText("Teacher's bathroom");
  await aim.at([-1.4, 0.6, 4.4]); // between the toilet (south-west) and the sink (east)
  await shot(page, 'teacher-bathroom');

  await use(page, aim, wc, 'teacher-bathroom/wc', 'Inspect');
  await expect(toast.last()).toHaveText("Toilet: The teacher's toilet. It cannot be used yet.");
  // The sink is used since Phase F (934e493): its tap and washing the hands, no Inspect.
  await aim.at(sink);
  await expectDebug(page, 'Focus', 'teacher-bathroom/sink');
  await expect(page.locator('.hud-prompt')).toContainText(
    /E\s*Turn on water\s*G\s*Wash your hands/,
  );

  // Back through the doorway; the Teacher Room's furniture still answers Inspect.
  await approach(page, aim, -1.5, 1.8, 0.2);
  await expectDebug(page, 'Room', 'teacher-room  grounded');
  await expect(toast.last()).toHaveText('Teacher Room');
  await approach(page, aim, 0, -1.2);
  await use(page, aim, [0, 0.93, -2.25], 'teacher-room/pc', 'Inspect');
  await expect(toast.last()).toHaveText(
    "Desktop computer: The teacher's desktop computer. It cannot be used yet.",
  );
  await approach(page, aim, 1, -1.4);
  await use(page, aim, [2.03, 1, -1.4], 'teacher-room/cabinet', 'Inspect');
  await expect(toast.last()).toContainText('Cabinet: A steel cabinet');
  await approach(page, aim, 1.2, -0.2);
  await use(page, aim, [1.95, 0.4, 0.8], 'teacher-room/bed', 'Inspect');
  await expect(toast.last()).toContainText('Bed: A simple single bed.');
  expect(errors).toEqual([]);
});
