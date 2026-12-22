import { expect, test } from '@playwright/test';
import { K_TEACHER, KINEMATICS, placed } from './station';
import { afterFrame, continueFrom, expectDebug, labSave, position, walkUntil } from './support';

// Climbing onto a bench top in the real app (PlayerSystem + PhysicsSystem): standing next to a
// clear part of a bench facing it, Space + holding W raises Position y continuously to the bench top
// (+0.9 m) where the player stays standing; walking off its far edge drops cleanly back onto the
// floor (y ≈ 0). Next to a cluttered tabletop spot, climbing is refused with a hint toast. Since
// Phase N11 the bench is Kinematics' demonstration bench (free-standing, `lab-bench` 2 × 0.8 m, top
// 0.9 m): its frame's +z is its front, the students' side; the steel ball and the desk lamp stand on
// its teacher's half (e2e/station.ts).

const BENCH = K_TEACHER.demoBench;
const BENCH_Y = 0.9;
const HALF_DEPTH = 0.4;
/** Its students' side's west half, clear: 0.45 m out from its front edge, facing it. */
const CLEAR_STAND = BENCH.at(0.5, 0, HALF_DEPTH + 0.45);
const CLEAR_SAVE = labSave(CLEAR_STAND, BENCH.at(0.5, BENCH_Y, 0.1));
/** Its far (teacher's) edge, and a point of the floor beyond it, 0.4 m out. */
const FAR_EDGE = BENCH.at(0, 0, -HALF_DEPTH);
const BEYOND = BENCH.at(0, 0, -HALF_DEPTH - 0.4);
const NEAR_EDGE = BENCH.at(0, 0, HALF_DEPTH);

// The desk lamp (`desk-lamp`, r = 0.08 m) stands 0.20 m in from the bench's teacher's edge, so all
// three climb landing insets (0.24, 0.14, 0.04 m) from that side hit its footprint, while the stance
// 0.45 m out from that edge, level with it, is completely clear for `continuePose`.
const LAMP = placed(`${KINEMATICS}/lamp`).position;
const [lampX, , lampZ] = LAMP;
const lampLocal = (() => {
  // The lamp in the bench's frame (yaw π: x and z both flip).
  const c = Math.cos(BENCH.yaw);
  const s = Math.sin(BENCH.yaw);
  const [dx, dz] = [lampX - BENCH.x, lampZ - BENCH.z];
  return { x: dx * c - dz * s, z: dx * s + dz * c };
})();
const CLUTTERED_STAND = BENCH.at(lampLocal.x, 0, -HALF_DEPTH - 0.45);
const CLUTTERED_SAVE = labSave(CLUTTERED_STAND, [lampX, BENCH_Y, lampZ]);

/** World z grows from the bench's front to its back when its frame turns π (the wing's). */
const towardsBack = Math.sign(FAR_EDGE[2] - NEAR_EDGE[2]);

test('climb onto the demonstration bench, stay on top, and walk off its far edge', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = await continueFrom(page, CLEAR_SAVE);
  await expectDebug(page, 'Room', `${KINEMATICS}\\s+grounded`);

  const start = await position(page);
  expect(Math.abs(start[1])).toBeLessThan(0.03);

  // Hold W and press Space to trigger the climb-up onto the bench.
  const ys: number[] = [start[1]];
  await page.keyboard.down('w');
  await afterFrame(page);
  await page.keyboard.press('Space');

  await expect
    .poll(
      async () => {
        const p = await position(page);
        const last = ys.at(-1)!;
        if (Math.abs(p[1] - last) > 0.002) ys.push(p[1]);
        return p[1];
      },
      { timeout: 20_000, intervals: [50] },
    )
    .toBeGreaterThanOrEqual(BENCH_Y - 0.02);
  await page.keyboard.up('w');

  // Position y rose continuously (saw intermediate heights, never a single 0 -> 0.9 m teleport).
  expect(ys.some((y) => y > 0.08 && y < BENCH_Y - 0.08)).toBe(true);
  for (let i = 1; i < ys.length; i++) {
    expect(ys[i]! - ys[i - 1]!, `climb y step ${i}`).toBeLessThan(0.75);
  }

  // Wait briefly and verify the player stays standing grounded on the +0.9 m bench top.
  await page.waitForTimeout(800);
  const onTop = await position(page);
  expect(Math.abs(onTop[1] - BENCH_Y)).toBeLessThan(0.04);
  expect((onTop[2] - NEAR_EDGE[2]) * towardsBack).toBeGreaterThan(0);
  expect((FAR_EDGE[2] - onTop[2]) * towardsBack).toBeGreaterThan(0);
  await expectDebug(page, 'Room', `${KINEMATICS}\\s+grounded`);

  // Walk straight forward off the far edge onto the floor (y ≈ 0).
  await walkUntil(page, 'w', (p) => (p[2] - BEYOND[2]) * towardsBack > 0 && p[1] < 0.05);
  await page.waitForTimeout(500);
  const landed = await position(page);
  expect(Math.abs(landed[1])).toBeLessThan(0.04);
  await expectDebug(page, 'Room', `${KINEMATICS}\\s+grounded`);
  expect(errors).toEqual([]);
});

test('refuses to climb onto a cluttered bench spot with a hint', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await continueFrom(page, CLUTTERED_SAVE);
  await expectDebug(page, 'Room', `${KINEMATICS}\\s+grounded`);
  const start = await position(page);
  expect(Math.hypot(start[0] - CLUTTERED_STAND[0], start[2] - CLUTTERED_STAND[2])).toBeLessThan(
    0.1,
  );

  await page.keyboard.down('w');
  await afterFrame(page);
  await page.keyboard.press('Space');
  await expect(page.locator('.hud-toast.warn')).toContainText('No clear space on top to climb.');
  await page.keyboard.up('w');

  // After the normal jump settles, the player remains on the floor (y ≈ 0), not on the 0.9 m bench.
  await page.waitForTimeout(1000);
  const p = await position(page);
  expect(Math.abs(p[1])).toBeLessThan(0.05);
  expect(errors).toEqual([]);
});
