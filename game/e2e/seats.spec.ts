import { expect, test, type Page } from '@playwright/test';
import { continueInto, sceneSave } from './saves';
import {
  Aim,
  approach,
  captureAt,
  expectDebug,
  menuContinue,
  position,
  shot,
  use,
  type Vec3,
} from './support';

// Seats (2026-12-01): E on a hub bench sits on its place looked at — the view from a seated eye,
// the capsule held at the seat (Position), no walking, looking free — and E, Space or a step
// stands up. ring-bench-3: a 2 m backless bench at (3.394, 0.394) turned 45°, its seat's top
// 0.45 m up (no person of the world sits on it). SwiftShader images, not GPU results.

const BENCH = 'simlab-hub/ring-bench-3';
const MIDDLE: Vec3 = [3.394, 0.3, 0.394];
/** Before it, towards the hub's middle, and 2.5 m out. */
const FRONT: Vec3 = [2.494, 0, -0.506];
const START: Vec3 = [0.894, 0, -2.106];
const SEATED = `sit ${BENCH} · eye 1\\.[12]\\d m`;

const across = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const yaw = async (page: Page) =>
  Number(/Look:\s+yaw (-?\d+)°/.exec(await page.locator('.debug-text').innerText())?.[1]);

test('walks to a hub bench, sits (E), looks around seated, cannot walk, stands up', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = await continueInto(page, sceneSave('simlab-hub', START, MIDDLE));
  const aim = new Aim(page);
  await aim.sync();
  await captureAt(page, { x: 640, y: 360 });
  await approach(page, aim, FRONT[0], FRONT[2], 0.35);

  await use(page, aim, MIDDLE, BENCH, 'Sit down');
  await expectDebug(page, 'Seat', SEATED);
  await expect(page.locator('.hud-prompt')).toContainText('Stand up');
  // The capsule is at the seat (its feet on the floor under it), and stays there (the 4 Hz debug
  // text may still show the frame that sat down, before the physics moved it).
  await expect
    .poll(async () => across(await position(page), [3.394, 0, 0.394]), { timeout: 10_000 })
    .toBeLessThan(0.05);
  const seat = await position(page);
  expect(Math.abs(seat[1])).toBeLessThan(0.05);
  await page.waitForTimeout(1000);
  expect(across(await position(page), seat)).toBeLessThan(0.01);

  // Looking round, seated: the view turns, the seat stays.
  await aim.sync();
  const before = await yaw(page);
  await aim.to(aim.yaw + 1.2, -0.9); // over the left shoulder, then down at the lap
  await page.waitForTimeout(300);
  expect(Math.abs((await yaw(page)) - before)).toBeGreaterThan(40);
  await expectDebug(page, 'Seat', SEATED);
  expect(across(await position(page), seat)).toBeLessThan(0.01);
  await aim.to(aim.yaw - 1.2, -0.9);
  await shot(page, 'seats-1-lap');
  await aim.to(aim.yaw, 0);
  await shot(page, 'seats-2-seated-view');

  // A step stands up first: no walking from the seat; back on the feet where they stood.
  await page.keyboard.down('s');
  await page.waitForTimeout(150);
  await page.keyboard.up('s');
  await expectDebug(page, 'Seat', '—');
  await page.waitForTimeout(400);
  expect(across(await position(page), FRONT)).toBeLessThan(0.8);

  // Sat down again, E stands up.
  await approach(page, aim, FRONT[0], FRONT[2], 0.35);
  await use(page, aim, MIDDLE, BENCH, 'Sit down');
  await expectDebug(page, 'Seat', SEATED);
  await page.keyboard.press('e');
  await expectDebug(page, 'Seat', '—');
  await page.waitForTimeout(400);
  expect(across(await position(page), FRONT)).toBeLessThan(0.5);
  expect(errors).toEqual([]);
});

test('a chair is sat on facing its front; the mirror shows the body seated', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem('simlab.settings.graphics', 'medium'));
  // The preparation room's chair (2.2, -1.85) at its desk, facing -z; its seat's top 0.46 m up.
  const chair: Vec3 = [2.2, 0.3, -1.85];
  const errors = await continueInto(page, sceneSave('preparation-room', [2.2, 0, -0.9], chair));
  // The save looks at the chair: no turn needed.
  await captureAt(page, { x: 640, y: 360 });
  await expectDebug(page, 'Focus', 'preparation-room/chair');
  await expect(page.locator('.hud-prompt')).toContainText('Sit down');
  await page.keyboard.press('e');
  await expectDebug(page, 'Seat', 'sit preparation-room/chair · eye 1\\.[12]\\d m');
  await expectDebug(page, 'Look', 'yaw -?[0-2]°'); // facing the chair's front, the desk
  // Turned to the full-length mirror on the far wall (-2.985, 1.25, 0.1): the body turns a little
  // towards the view, the head the rest.
  const aim = new Aim(page);
  await aim.sync();
  await aim.to(1.92, -0.02);
  await page.waitForTimeout(1500);
  await shot(page, 'seats-3-mirror');
  expect(errors).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test('the touch E button sits down and stands up; a drag looks round seated', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));
    const save = sceneSave('simlab-hub', FRONT, MIDDLE);
    await page.addInitScript(
      ({ key, value }) => {
        if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
      },
      { key: 'simlab.save.slot-1', value: JSON.stringify(save) },
    );
    await page.goto('/?device=phone&debug=1');
    await menuContinue(page);
    await expectDebug(page, 'Scene', 'simlab-hub');
    await expectDebug(page, 'Phase', 'playing');
    await expectDebug(page, 'Device', 'phone');
    await expectDebug(page, 'Focus', BENCH);
    const controls = page.locator('.touch-controls');
    const useButton = controls.getByRole('button', { name: 'E Use' });
    await expect(useButton).toHaveAttribute('aria-hidden', 'false');
    await expect(page.locator('.hud-prompt')).toContainText('Sit down');

    await useButton.click();
    await expectDebug(page, 'Seat', SEATED);
    await expect(page.locator('.hud-prompt')).toContainText('Stand up');
    await expect(useButton).toHaveAttribute('aria-hidden', 'false'); // E stays: it stands up
    await shot(page, 'seats-4-phone-seated');

    // A drag on the free screen turns the view; still seated.
    const before = await yaw(page);
    await page.mouse.move(420, 180);
    await page.mouse.down();
    await page.mouse.move(560, 180, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    expect(await yaw(page)).toBeLessThan(before - 10);
    await expectDebug(page, 'Seat', SEATED);

    await useButton.click();
    await expectDebug(page, 'Seat', '—');
    await page.waitForTimeout(400);
    expect(across(await position(page), FRONT)).toBeLessThan(0.1);
    expect(errors).toEqual([]);
  });
});
