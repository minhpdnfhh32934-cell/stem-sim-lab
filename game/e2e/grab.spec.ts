import { expect, type Page, test } from '@playwright/test';
import { K_DOOR, K_TEACHER } from './station';
import { captureAt, walkUntil, menuNewGame } from './support';

// Phase 3 player workflow in the real app: aim with the mouse, grab with E, carry, drop onto the
// bench, grab again, throw at the wall with the left mouse button. State is read from the dev
// debug panel; aiming uses the exact mouse deltas sent (0.0025 rad per pixel, config default).
// Since Phase N11 the ball lies on Kinematics' demonstration bench, reached from the gallery's
// spawn through Kinematics' sliding door (e2e/station.ts).

const SENSITIVITY = 0.0025;
const EYE_HEIGHT = 1.75 * 0.93; // default character (male researcher)
const BENCH_TOP = 0.9;
const R = 0.04;
const WEST_WALL = -5;
const BALL = 'phys-kinematics/steel-ball';
const BALL_LINE =
  /phys-kinematics\/steel-ball\s+(-?[\d.]+), (-?[\d.]+), (-?[\d.]+) m\s+([\d.]+) m\/s(?:\s+yaw -?\d+°)?(\s+asleep)?/;
/** The demonstration bench: its teacher's side (its frame's −z), against which the player stands. */
const BENCH = K_TEACHER.demoBench;
const AGAINST = BENCH.floor(-0.4, -0.4 - 0.3);
const INSIDE = BENCH.floor(-0.4, -0.4 - 1.2);
const CENTER = { x: 640, y: 360 };

interface Snapshot {
  player: [number, number, number];
  ball: { position: [number, number, number]; speed: number; asleep: boolean };
  holding: string;
}

async function snapshot(page: Page): Promise<Snapshot> {
  const text = await page.locator('.debug-text').innerText();
  const p = /Position:\s+(-?[\d.]+), (-?[\d.]+), (-?[\d.]+) m/.exec(text);
  const b = BALL_LINE.exec(text);
  const h = /Holding:\s+(\S+)/.exec(text);
  if (!p || !b || !h) throw new Error(`debug panel not readable:\n${text}`);
  return {
    player: [Number(p[1]), Number(p[2]), Number(p[3])],
    ball: {
      position: [Number(b[1]), Number(b[2]), Number(b[3])],
      speed: Number(b[4]),
      asleep: b[5] !== undefined,
    },
    holding: h[1] ?? '',
  };
}

/** Tracks the view direction from the known spawn orientation plus the mouse deltas sent. */
class Aim {
  constructor(
    private readonly page: Page,
    public yaw: number,
    public pitch: number,
  ) {}

  /** Captures the mouse with the cursor centred (moves while not captured do not look). */
  async capture(): Promise<void> {
    await this.page.evaluate(() => document.exitPointerLock());
    await expect.poll(() => this.page.evaluate(() => document.pointerLockElement)).toBeNull();
    await captureAt(this.page, CENTER);
  }

  async to(yaw: number, pitch: number): Promise<void> {
    // In moves of at most 300 px, the mouse captured again at the centre before each: one move of
    // the whole half turn (628 px) ran the cursor to the window's edge and the game read a quarter
    // of the turn short (GPU 2026-12-05: yaw 66°, not 90°), as support.Aim learnt (≤600 px steps).
    let dx = Math.round((this.yaw - yaw) / SENSITIVITY);
    let dy = Math.round((this.pitch - pitch) / SENSITIVITY);
    do {
      const sx = Math.max(-300, Math.min(300, dx));
      const sy = Math.max(-300, Math.min(300, dy));
      await this.capture();
      await this.page.mouse.move(CENTER.x + sx, CENTER.y + sy, { steps: 12 });
      this.yaw -= sx * SENSITIVITY;
      this.pitch -= sy * SENSITIVITY;
      dx -= sx;
      dy -= sy;
    } while (dx !== 0 || dy !== 0);
  }

  /** Looks at a world point from the player's current eye position. */
  async at(player: readonly number[], point: readonly number[]): Promise<void> {
    const dx = (point[0] ?? 0) - (player[0] ?? 0);
    const dy = (point[1] ?? 0) - ((player[1] ?? 0) + EYE_HEIGHT);
    const dz = (point[2] ?? 0) - (player[2] ?? 0);
    await this.to(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
  }

  /** The point `distance` metres along the current aim from the eye. */
  point(player: readonly number[], distance: number): [number, number, number] {
    const cp = Math.cos(this.pitch);
    return [
      (player[0] ?? 0) - Math.sin(this.yaw) * cp * distance,
      (player[1] ?? 0) + EYE_HEIGHT + Math.sin(this.pitch) * distance,
      (player[2] ?? 0) - Math.cos(this.yaw) * cp * distance,
    ];
  }
}

const distance = (a: readonly number[], b: readonly number[]) =>
  Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));

async function expectDebug(page: Page, label: string, value: string) {
  await expect(page.locator('.debug-text')).toContainText(new RegExp(`${label}:\\s+${value}`), {
    timeout: 10_000,
  });
}

test('grab the steel ball, carry it, drop it on the bench, then throw it at the wall', async ({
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
  await page.getByLabel('Scene to load').selectOption('physics-lab');
  await page.getByRole('button', { name: 'Load scene' }).click();
  await expectDebug(page, 'Scene', 'physics-lab');
  const aim = new Aim(page, -Math.PI / 2, 0); // spawn orientation: facing +X

  // Walk to Kinematics' demonstration bench (Phase N11; spawn x = −4, z = 0 facing +X): east along
  // the gallery to Kinematics' door, strafe left (north) through it (it opens on the walk up), back
  // west along the teacher's area past the bench's end, then strafe left into its teacher's side
  // (closed loops: a timed hold falls short at a software frame rate).
  await walkUntil(page, 'w', ([x]) => x >= K_DOOR.centre.x - 0.1);
  await walkUntil(page, 'a', ([, , z]) => z <= INSIDE.z);
  await walkUntil(page, 's', ([x]) => x <= AGAINST.x);
  await page.keyboard.down('a');
  await page.waitForTimeout(2500);
  await page.keyboard.up('a');
  {
    const text = await page.locator('.debug-text').innerText();
    const p = /Position:\s+(-?[\d.]+), (-?[\d.]+), (-?[\d.]+) m/.exec(text);
    expect(Math.abs(Number(p?.[3]) - AGAINST.z)).toBeLessThan(0.05);
  }
  // Asleep on the bench, read from beside it: the debug panel lists the four nearest dynamic
  // bodies (N7/N8 put many in the hall).
  await expect.poll(async () => (await snapshot(page)).ball.asleep, { timeout: 10_000 }).toBe(true);
  let s = await snapshot(page);
  const spawn = s.ball.position;

  // Look at the ball: the prompt offers E Grab and G Inspect (the second action moved from F to G
  // in N8a, a2d333d). G inspects it without picking it up; E picks it up.
  await aim.at(s.player, spawn);
  await expectDebug(page, 'Focus', BALL);
  await expect(page.locator('.hud-prompt')).toContainText(/E\s*Grab\s*G\s*Inspect/);
  await page.keyboard.press('g');
  await expect(page.locator('.hud-toast').last()).toHaveText(
    'Steel ball: A polished steel ball used for kinematics experiments.',
  );
  await expectDebug(page, 'Holding', '—');
  await page.keyboard.press('e');
  await expectDebug(page, 'Holding', BALL);
  await expect(page.locator('.hud-prompt')).toContainText('Drop');
  await expect(page.locator('.hud-prompt')).toContainText('LMB');
  await expect(page.locator('.hud-prompt')).toContainText('Throw');

  // Turn while holding: the ball follows to the new hold point, 0.45 m along the aim (config
  // player.holdDistance: an arm's reach; the hold reaches no further this little below level).
  await aim.to(-0.1, -0.35); // towards the bench (−Z), a little aside
  const holdPoint = aim.point(s.player, 0.45);
  await expect
    .poll(async () => distance((await snapshot(page)).ball.position, holdPoint), { timeout: 5000 })
    .toBeLessThan(0.03);
  s = await snapshot(page);
  const held = s.ball.position;
  expect(distance(held, spawn)).toBeGreaterThan(0.3);
  expect(held[1]).toBeGreaterThan(BENCH_TOP + R + 0.25);
  await page.screenshot({ path: 'test-results/grab-holding.png' });

  // E drops it: it falls onto the bench below the hold point and stays there.
  await page.keyboard.press('e');
  await expectDebug(page, 'Holding', '—');
  await expect.poll(async () => (await snapshot(page)).ball.asleep, { timeout: 10_000 }).toBe(true);
  s = await snapshot(page);
  const landed = s.ball.position;
  expect(Math.abs(landed[1] - (BENCH_TOP + R))).toBeLessThanOrEqual(0.0025);
  expect(Math.abs(landed[0] - held[0])).toBeLessThan(0.05);
  expect(Math.abs(landed[2] - held[2])).toBeLessThan(0.05);
  // No snapping back to the placement (that would be ~0 m): held at an arm's reach (0.45 m), it
  // lands about 0.3 m from where it lay.
  expect(distance(landed, spawn)).toBeGreaterThan(0.1);
  await page.screenshot({ path: 'test-results/grab-dropped.png' });

  // Grab it again and throw it at the west wall, 2 m away.
  await aim.at(s.player, landed);
  await expectDebug(page, 'Focus', BALL);
  await page.keyboard.press('e');
  await expectDebug(page, 'Holding', BALL);
  await aim.to(Math.PI / 2, 0.1);
  const throwFrom = aim.point(s.player, 0.45); // the hold distance: this little above level, as ahead
  await expect
    .poll(async () => distance((await snapshot(page)).ball.position, throwFrom), { timeout: 5000 })
    .toBeLessThan(0.03);
  // Every refresh of the debug panel (4 Hz) is kept from the throw on, in the page: polling it
  // from here missed the flight's short stay by the wall at the lab's software frame rate.
  await page.evaluate(() => {
    const seen: number[] = [];
    (window as unknown as { ballX: number[] }).ballX = seen;
    const panel = document.querySelector('.debug-text');
    if (!panel) return;
    new MutationObserver(() => {
      const m = /phys-kinematics\/steel-ball\s+(-?[\d.]+),/.exec(panel.textContent);
      if (m) seen.push(Number(m[1]));
    }).observe(panel, { childList: true, characterData: true, subtree: true });
  });
  await page.mouse.down();
  await page.mouse.up();
  await expectDebug(page, 'Holding', '—');

  // The flight: it heads west, never passes the wall, and comes back (a bounce).
  const flight = () => page.evaluate(() => (window as unknown as { ballX: number[] }).ballX);
  const bounce = (xs: number[]) => {
    const min = Math.min(...xs);
    return min < -4.5 && xs.slice(xs.indexOf(min)).some((x) => x > min + 0.2);
  };
  await expect.poll(async () => bounce(await flight()), { timeout: 10_000 }).toBe(true);
  const xs = await flight();
  const minX = Math.min(...xs);
  const bounced = bounce(xs);
  expect(minX).toBeLessThan(-4.5);
  expect(minX).toBeGreaterThan(WEST_WALL + R - 0.01);
  expect(bounced).toBe(true);
  await page.screenshot({ path: 'test-results/grab-thrown.png' });

  // The Physics wing (Phase N11: gallery, Kinematics, Electricity, booth, Dynamics, Energy &
  // Momentum, Optics, Fluids, Heat & Gases, Waves and its darkroom, Magnetism & Nuclear) as the
  // debug panel counts it after load and this walk (the old hall's: 141 bodies, 293 colliders).
  await expectDebug(page, 'Physics', 'ready · bodies 217 · colliders 813');
  await expect(page.locator('.debug-text')).not.toContainText('[failed]');
  expect(errors).toEqual([]);
});
