import { expect, type Page, test } from '@playwright/test';
import { TOWER_HAND, TOWER_ID, TOWER_MAGNET, towerStates } from './byHand';
import { HUB_DOOR, KINEMATICS, placed } from './station';
import {
  continueFrom,
  expectDebug,
  labSave,
  pixel,
  position,
  menuContinue,
  openSettings,
  settingsSection,
  type Vec3,
} from './support';

// Settings in the main menu: the interface language is a preference of the browser (its own
// localStorage key, outside the save), Vietnamese by default and restored on the next visit. The
// graphics tests' free-fall runs (Phase N3: the tower worked by hand, its desk gone) Continue from
// a save of the tower assembled by hand (the entity states an assembly keeps: the electromagnet at
// h 1.5 m holding the ball, the light gate plumb, the timer; Earth), the player before it looking
// at the electromagnet: E on it switches it off (RUN), with no step to walk. No desk, so these
// tests outlive the desks (N4–N6). Phase N3 changes written blind: NOT RUN.

const KEY = 'simlab.settings.language';

/** Before the free-fall tower assembled by hand (h 1.5 m, Earth), looking at the electromagnet. */
const TOWER_SAVE = labSave(
  [TOWER_HAND.stand.x, 0, TOWER_HAND.stand.z],
  TOWER_HAND.magnet(1.5),
  towerStates(),
);

/**
 * RUN by hand, the desk's RUN button gone: the electromagnet in view (the save's look, untouched)
 * offers to be switched off; E drops the ball.
 */
async function switchOff(page: Page) {
  await expectDebug(page, 'Focus', TOWER_MAGNET);
  await expect(page.locator('.hud-prompt')).toContainText('Switch off the electromagnet');
  await page.keyboard.press('e');
}

test('menu language: Vietnamese by default, English from Settings, restored on reload; an unknown stored value gives Vietnamese', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  const settings = page.locator('.menu-settings-open');

  // Clear the config's English seed once so this test sees a true first visit (not on reload).
  await page.addInitScript((key) => {
    if (sessionStorage.getItem('simlab.test.cleared') !== null) return;
    sessionStorage.setItem('simlab.test.cleared', '1');
    localStorage.removeItem(key);
  }, KEY);

  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Chơi', exact: true })).toBeVisible();
  await expect(page.getByText('Mô phỏng phòng thí nghiệm khoa học')).toBeVisible();
  await expect(page.getByRole('button', { name: /Chọn nhân vật/ })).toContainText('Khoa');
  await expect(settings).toHaveText('Cài đặt');
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBeNull();
  await expect(page.getByLabel('Tiếng Việt')).toBeHidden(); // Settings starts closed
  await page.screenshot({ path: 'test-results/settings-menu-vi.png' });

  // The longer Vietnamese texts still fit a narrow window.
  await page.setViewportSize({ width: 430, height: 860 });
  const box = await page.locator('.menu-panel').boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(430);
  await page.screenshot({ path: 'test-results/settings-menu-vi-430x860.png' });
  await page.setViewportSize({ width: 1280, height: 720 });

  await settings.click();
  await expect(page.locator('.settings-page .stage-title')).toHaveText('Cài đặt');
  await expect(page.getByRole('group', { name: 'Ngôn ngữ' })).toBeVisible();
  await expect(page.getByLabel('Tiếng Việt')).toBeChecked();
  await page.screenshot({ path: 'test-results/settings-page-vi.png' });

  await page.getByLabel('English').check();
  await expect(page.locator('.settings-page .stage-title')).toHaveText('Settings');
  await expect(page.getByRole('group', { name: 'Language' })).toBeVisible();
  // Back to the menu's panel (the Settings page is in its place), in English.
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByText('Scientific laboratory simulation')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: /Choose your character/ })).toContainText('Khoa');
  await expect(settings).toHaveText('Settings');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe('en');

  await page.reload();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await settings.click();
  await expect(page.getByLabel('English')).toBeChecked();

  // A value this version does not know (edited, or from a later version) falls back to Vietnamese.
  await page.evaluate((key) => localStorage.setItem(key, 'fr'), KEY);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Chơi', exact: true })).toBeVisible();
  await settings.click();
  await expect(page.getByLabel('Tiếng Việt')).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  expect(errors).toEqual([]);
});

const CAP_KEY = 'simlab.settings.frameCap';

/** The developer panel's FPS line: the measured rate and the cap it names. */
/**
 * Whether the page draws on the software renderer (SwiftShader) or a graphics card (the GPU lane,
 * SIMLAB_E2E_GPU=1): the presets suggested and what the High dialog says differ (GPU 2026-12-05).
 */
async function software(page: Page): Promise<boolean> {
  const text = await page.locator('.debug-text').innerText();
  return /GPU:.*SwiftShader/i.test(text);
}

async function fpsLine(page: Page) {
  const text = await page.locator('.debug-text').innerText();
  const m = /FPS:\s+(\d+) \(cap (\w+), graphics (\w+)\)/.exec(text);
  if (!m) throw new Error(`no FPS line:\n${text}`);
  return { fps: Number(m[1]), cap: m[2], graphics: m[3] };
}

test('FPS limit: 60 FPS by default, kept on reload apart from the language, the same field in the pause menu', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // Clear the config's no-cap seed once (not on reload) so the game's own default shows.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('simlab.test.capCleared') !== null) return;
    sessionStorage.setItem('simlab.test.capCleared', '1');
    localStorage.removeItem('simlab.settings.frameCap');
  });
  // In the Physics gallery by its hub door, looking along it (any save would do).
  const errors = await continueFrom(
    page,
    labSave([HUB_DOOR.at[0] + 1, 0, 0], [HUB_DOOR.at[0] + 6, 1.4, 0]),
  );
  // Back to the Home to start there (the save is in place for Continue).
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Back to the main menu' }).click();
  await expectDebug(page, 'Phase', 'menu');

  // The limit is a row of choices (2026-11-12), one per step, the current one chosen.
  const limit = page.getByRole('group', { name: 'FPS limit' });
  const cap = (name: string) => limit.getByRole('radio', { name });
  await openSettings(page, 'graphics');
  await expect(cap('60 FPS')).toBeChecked(); // 60 FPS at first (08/12/2026)
  await expect(limit.locator('label')).toHaveText([
    '30 FPS',
    '60 FPS',
    '90 FPS',
    '120 FPS',
    'No limit',
  ]);
  await expect(limit).toHaveAccessibleDescription(
    'Limits the frame rate to balance smoothness, power use and system load.',
  );
  expect((await fpsLine(page)).cap).toBe('60');
  await cap('No limit').check();
  await expect.poll(async () => (await fpsLine(page)).cap).toBe('none');
  const free = await fpsLine(page);

  // 30 FPS: applies at once, measured on the frames that run (the panel counts them).
  await cap('30 FPS').check();
  expect(await page.evaluate((key) => localStorage.getItem(key), CAP_KEY)).toBe('30');
  await expect.poll(async () => (await fpsLine(page)).cap).toBe('30');
  await expect
    .poll(async () => (await fpsLine(page)).fps, { timeout: 10_000 })
    .toBeLessThanOrEqual(31);
  test.info().annotations.push({
    type: 'measured',
    description: `menu FPS with no limit ${free.fps}, at 30 FPS ${(await fpsLine(page)).fps}`,
  });

  // Kept on reload; the language is its own setting, untouched.
  await page.reload();
  await openSettings(page, 'graphics');
  await expect(cap('30 FPS')).toBeChecked();
  // Still the config's English seed, untouched by changing the cap.
  expect(await page.evaluate(() => localStorage.getItem('simlab.settings.language'))).toBe('en');
  await settingsSection(page, 'general');
  await page.getByLabel('Tiếng Việt').check();
  await settingsSection(page, 'graphics');
  const vi = page.getByRole('group', { name: 'Giới hạn FPS' });
  await expect(vi.getByRole('radio', { name: '30 FPS' })).toBeChecked();
  await expect(vi.locator('label').last()).toHaveText('Không giới hạn');
  await settingsSection(page, 'general');
  await page.getByLabel('English').check();
  expect(await page.evaluate((key) => localStorage.getItem(key), CAP_KEY)).toBe('30');

  // In the pause menu: the same field (one element), still paused while it changes.
  await menuContinue(page);
  await expectDebug(page, 'Phase', 'playing');
  await page.keyboard.press('Escape');
  await expectDebug(page, 'Phase', 'playing · paused');
  await page.getByRole('button', { name: 'Settings' }).click();
  await settingsSection(page, 'graphics');
  await expect(limit).toHaveCount(1);
  await expect(cap('30 FPS')).toBeChecked();
  await cap('No limit').check();
  await expect.poll(async () => (await fpsLine(page)).cap).toBe('none');
  await expectDebug(page, 'Phase', 'playing · paused');
  await page.setViewportSize({ width: 360, height: 640 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(360);
  await expect(limit).toBeInViewport();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: 'Back' }).click();
  await expectDebug(page, 'Phase', 'playing · paused');

  // A value this version does not offer falls back to the default, 60 FPS.
  await page.evaluate((key) => localStorage.setItem(key, '45'), CAP_KEY);
  await page.reload();
  await openSettings(page, 'graphics');
  await expect(cap('60 FPS')).toBeChecked();
  expect(errors).toEqual([]);
});

/** Luminance (0–255) of a screen pixel: its sRGB channels weighted as the eye weighs them. */
async function luminance(page: Page, x: number, y: number) {
  const [r = 0, g = 0, b = 0] = await pixel(page, x, y);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test('Physics Lab ceiling: lit level with its walls and darker than its lamps, under Low, Medium and High', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // In Kinematics (Phase N11; 6 m high, as the old hall), looking up the room at its north wall:
  // the launch lane's middle ceiling panel (it glows, no light of its own) at the top right (4.7 m
  // right, 4.7 m ahead), the ceiling beyond it, the north wall below the middle, under its room
  // sign (clear of the HUD and the debug panel) — the view's angles of the old hall's (Phase N1:
  // from its west end at its fill light-2), the wall 18 m ahead, not 9.7. Unlit, the ceiling read
  // 113 against the wall's 167 (P3.11).
  // Medium chosen on an earlier visit: on this software renderer the game would start at Low.
  await page.addInitScript(() => localStorage.setItem('simlab.settings.graphics', 'medium'));
  const [lx, , lz] = placed(`${KINEMATICS}/housing-5`).position;
  const stand: Vec3 = [lx - 4.73, 0, lz + 4.73];
  const errors = await continueFrom(page, labSave(stand, [stand[0] + 0.3, 4.2, stand[2] - 11.132]));
  for (const quality of ['Medium', 'Low']) {
    if (quality !== 'Medium') {
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Settings' }).click();
      await settingsSection(page, 'graphics');
      await page.getByRole('group', { name: 'Graphics quality' }).getByLabel(quality).check();
      await page.getByRole('button', { name: 'Back' }).click();
      await page.getByRole('button', { name: 'Resume' }).click();
      await expect(page.locator('.pause')).toBeHidden();
    }
    await expect.poll(async () => (await fpsLine(page)).graphics).toBe(quality.toLowerCase());
    await page.waitForTimeout(500); // drawn with the new lights
    const ceiling = [await luminance(page, 640, 230), await luminance(page, 900, 230)];
    const wall = await luminance(page, 580, 440); // the north wall, under its room sign
    const lamp = await luminance(page, 1100, 60); // the lane's middle ceiling panel
    for (const value of ceiling) {
      expect(value, `${quality}: ceiling against wall ${wall}`).toBeGreaterThanOrEqual(wall - 10);
      expect(value, `${quality}: ceiling against lamp ${lamp}`).toBeLessThanOrEqual(lamp - 20);
    }
  }
  expect(errors).toEqual([]);
});

test.skip('Physics Lab pendulum bay: as bright under High as under Medium, no veil from the room light', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // Looking −z across the pendulum bay: its back wall and navy sign face +z, where the room
  // light's brightest panel lit them from the front until it was turned overhead
  // (ROOM_LIGHT_TILT in WorldRenderer). Under High they read 13 above Medium on the GPU then, 0
  // and 2 now. The points are clear of the HUD, the debug panel and the rig.
  // Skipped since 2026-11-18: it compared the former Medium (no room light) with the former High,
  // now Medium; the level it measured against is gone. Phase N1 carried the stand and the view
  // with the pendulum (now looking +x in the tall-rig corner; its sign is gone): its pixels were not
  // chosen anew.
  await page.addInitScript(() => localStorage.setItem('simlab.settings.graphics', 'medium'));
  const errors = await continueFrom(page, labSave([26.2, 0, -5.8], [31, 2.2, -5.8]));
  const points = [
    ['wall above the sign', 440, 250],
    ['wall beside the rig', 900, 420],
    ['sign', 760, 335],
  ] as const;
  const read = async () => {
    await page.waitForTimeout(500); // drawn with the current lights
    const levels: number[] = [];
    for (const [, x, y] of points) levels.push(await luminance(page, x, y));
    return levels;
  };
  await expect.poll(async () => (await fpsLine(page)).graphics).toBe('medium');
  const medium = await read();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings' }).click();
  await settingsSection(page, 'graphics');
  await page.getByRole('group', { name: 'Graphics quality' }).getByLabel('High').check();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.locator('.pause')).toBeHidden();
  await expect.poll(async () => (await fpsLine(page)).graphics).toBe('high');
  const high = await read();
  points.forEach(([name], i) =>
    expect(
      Math.abs(high[i]! - medium[i]!),
      `${name}: High ${high[i]} against Medium ${medium[i]}`,
    ).toBeLessThanOrEqual(6),
  );
  expect(errors).toEqual([]);
});

test('graphics quality: Low by default on a software renderer (Medium on a GPU), switched from the pause menu at once, a free-fall run under Medium at 30 FPS gives the theory', async ({
  page,
}) => {
  test.setTimeout(180_000);
  // Before the tower assembled by hand, looking at the electromagnet (h 1.5 m, Earth); 30 FPS chosen
  // on an earlier visit.
  await page.addInitScript(() => localStorage.setItem('simlab.settings.frameCap', '30'));
  const errors = await continueFrom(page, TOWER_SAVE);
  await expectDebug(page, 'Station', `${TOWER_ID} configured height=1.5 gravity=9.81 `);
  // The renderer suggests Low on SwiftShader, Medium on a graphics card; nothing is stored until
  // the player picks.
  const soft = await software(page);
  await expect.poll(async () => (await fpsLine(page)).graphics).toBe(soft ? 'low' : 'medium');
  expect(await page.evaluate(() => localStorage.getItem('simlab.settings.graphics'))).toBe(null);

  // The pause menu's settings: three presets (High asks first: its own test), keyboard
  // reachable, Vietnamese; Medium applies at once.
  await page.keyboard.press('Escape');
  await expectDebug(page, 'Phase', 'playing · paused');
  await page.getByRole('button', { name: 'Settings' }).click();
  await settingsSection(page, 'graphics');
  const group = page.getByRole('group', { name: 'Graphics quality' });
  await expect(group.getByRole('radio')).toHaveCount(3);
  await expect(group.getByLabel(soft ? 'Low' : 'Medium')).toBeChecked();
  if (!soft) {
    // Suggested Medium on a graphics card: Low first, so Medium below is a change applied at once.
    await group.getByLabel('Low').focus();
    await page.keyboard.press('Space');
    await expect(group.getByLabel('Low')).toBeChecked();
    await expect.poll(async () => (await fpsLine(page)).graphics).toBe('low');
  }
  await group.getByLabel('Medium').focus();
  await page.keyboard.press('Space');
  await expect(group.getByLabel('Medium')).toBeChecked();
  await expect.poll(async () => (await fpsLine(page)).graphics).toBe('medium');
  expect(await page.evaluate(() => localStorage.getItem('simlab.settings.graphics'))).toBe(
    'medium',
  );
  await expectDebug(page, 'Phase', 'playing · paused'); // still paused
  await page.setViewportSize({ width: 360, height: 640 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(360);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.locator('.pause')).toBeHidden();
  await expect(page.locator('canvas')).toHaveCount(1);

  // RUN under Medium and a 30 FPS cap (the electromagnet switched off by hand): the deterministic
  // model's own values, as with no cap.
  await switchOff(page);
  const t = Math.sqrt((2 * 1.5) / 9.81).toFixed(3);
  const v = (-Math.sqrt(2 * 9.81 * 1.5)).toFixed(3);
  await expectDebug(
    page,
    'Station',
    `${TOWER_ID} completed .* fall-time=${t} impact-velocity=${v} `,
  );

  // Kept on reload, with the cap; an unknown stored value gives the default.
  await page.reload();
  await openSettings(page, 'graphics');
  await expect(
    page.getByRole('group', { name: 'Graphics quality' }).getByLabel('Medium'),
  ).toBeChecked();
  await settingsSection(page, 'general');
  await page.getByLabel('Tiếng Việt').check();
  await settingsSection(page, 'graphics');
  await expect(
    page.getByRole('group', { name: 'Chất lượng đồ họa' }).getByLabel('Trung bình'),
  ).toBeChecked();
  await settingsSection(page, 'general');
  await page.getByLabel('English').check();
  await page.evaluate(() => localStorage.setItem('simlab.settings.graphics', 'extreme'));
  await page.reload();
  await openSettings(page, 'graphics');
  await expect(
    page.getByRole('group', { name: 'Graphics quality' }).getByLabel(soft ? 'Low' : 'Medium'),
  ).toBeChecked();
  expect(errors).toEqual([]);
});

test('High asks first, with the minimum against this computer; below it, a second warning; Esc and Cancel keep the preset, Turn on High switches and is kept; a run gives the same theory; a stored "ultra" loads as High', async ({
  page,
}) => {
  // Its run under High: ~3 s a frame on SwiftShader, more while the machine is busy (2026-11-30).
  test.setTimeout(360_000);
  // Before the tower assembled by hand, looking at the electromagnet (h 1.5 m, Earth); Medium chosen
  // on an earlier visit (only if none is stored: the script runs again on the reload below).
  await page.addInitScript(() => {
    if (localStorage.getItem('simlab.settings.graphics') === null) {
      localStorage.setItem('simlab.settings.graphics', 'medium');
    }
  });
  const errors = await continueFrom(page, TOWER_SAVE);
  await expectDebug(page, 'Station', `${TOWER_ID} configured height=1.5 gravity=9.81 `);
  await expect.poll(async () => (await fpsLine(page)).graphics).toBe('medium');

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings' }).click();
  await settingsSection(page, 'graphics');
  const group = page.getByRole('group', { name: 'Graphics quality' });
  // Ultra is gone (owner, 2026-12-14): High is the last of three.
  await expect(group.getByRole('radio', { name: 'Ultra' })).toHaveCount(0);
  const dialog = page.getByRole('dialog', { name: 'Turn on High graphics?' });
  // Chosen: the dialog, the preset unchanged, its notes (on SwiftShader the software warning too).
  const soft = await software(page);
  await group.getByRole('radio', { name: /^High/ }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Turn on High' })).toBeVisible();
  await expect(group.getByLabel('Medium')).toBeChecked();
  await expect(dialog.locator('li')).toHaveCount(soft ? 4 : 3);
  await expect(dialog.locator('table')).toContainText('RTX 4060');
  await expect(dialog.locator('table')).toContainText('Graphics memory');
  if (soft) {
    // The minimum against this computer: SwiftShader, no graphics card — not advised.
    await expect(dialog.locator('.ultra-mark.short').first()).toHaveText('✘');
    await expect(dialog.locator('.ultra-expect')).toContainText('Not advised');
    await expect(dialog).toContainText('without a graphics card');
  } else {
    // A graphics card of the minimum's class (the GPU lane's RTX 5070): good, nothing short.
    await expect(dialog.locator('.ultra-mark.short')).toHaveCount(0);
    await expect(dialog.locator('.ultra-expect')).toContainText('Good');
    await expect(dialog).not.toContainText('without a graphics card');
  }
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  // Esc closes the dialog only: still paused, still Medium.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expectDebug(page, 'Phase', 'playing · paused');
  expect((await fpsLine(page)).graphics).toBe('medium');
  // Cancel keeps Medium too.
  await group.getByRole('radio', { name: /^High/ }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(group.getByLabel('Medium')).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('simlab.settings.graphics'))).toBe(
    'medium',
  );
  // Below the minimum (SwiftShader): Turn on High asks a second time, Keep first; kept, still
  // Medium. A computer that meets it is not asked again (Turn on High switches: below, in
  // Vietnamese).
  if (soft) {
    const warning = page.getByRole('alertdialog', { name: 'Below the minimum for High' });
    await group.getByRole('radio', { name: /^High/ }).click();
    await dialog.getByRole('button', { name: 'Turn on High' }).click();
    await expect(dialog).toBeHidden();
    await expect(warning).toBeVisible();
    await expect(warning).toContainText('No graphics card is drawing the game.');
    await expect(warning.getByRole('button', { name: 'Keep the current level' })).toBeFocused();
    await warning.getByRole('button', { name: 'Keep the current level' }).click();
    await expect(warning).toBeHidden();
    await expect(group.getByLabel('Medium')).toBeChecked();
    expect((await fpsLine(page)).graphics).toBe('medium');
  }
  // In Vietnamese, then turned on (anyway).
  await settingsSection(page, 'general');
  await page.getByLabel('Tiếng Việt').check();
  await settingsSection(page, 'graphics');
  await page
    .getByRole('group', { name: 'Chất lượng đồ họa' })
    .getByRole('radio', { name: /^Cao/ })
    .click();
  const vi = page.getByRole('dialog', { name: 'Bật đồ họa Cao?' });
  await expect(vi).toBeVisible();
  await vi.getByRole('button', { name: 'Bật Cao' }).click();
  await expect(vi).toBeHidden();
  const viWarning = page.getByRole('alertdialog', {
    name: 'Chưa đạt cấu hình tối thiểu cho Cao',
  });
  if (soft) {
    await viWarning.getByRole('button', { name: 'Vẫn bật' }).click();
    await expect(viWarning).toBeHidden();
  } else {
    await expect(viWarning).toBeHidden(); // meets the minimum: not asked again
  }
  await settingsSection(page, 'general');
  await page.getByLabel('English').check();
  await settingsSection(page, 'graphics');
  await expect(group.getByRole('radio', { name: /^High/ })).toBeChecked();
  await expect.poll(async () => (await fpsLine(page)).graphics).toBe('high');
  expect(await page.evaluate(() => localStorage.getItem('simlab.settings.graphics'))).toBe('high');

  // Resumed under High: a free-fall run gives the deterministic model's own values.
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.locator('.pause')).toBeHidden();
  await page.waitForTimeout(1500); // the post-processing chunk loaded and compiled
  await page.screenshot({ path: 'test-results/high-free-fall.png' });
  await switchOff(page); // the electromagnet, by hand
  const t = Math.sqrt((2 * 1.5) / 9.81).toFixed(3);
  const v = (-Math.sqrt(2 * 9.81 * 1.5)).toFixed(3);
  // High on SwiftShader: ~3 s a frame, the 0.55 s run ~20 s alone, ~2 min while the machine is busy.
  await expect(page.locator('.debug-text')).toContainText(
    new RegExp(`Station:\\s+${TOWER_ID} completed .* fall-time=${t} impact-velocity=${v} `),
    { timeout: 150_000 },
  );
  // Kept on reload without asking again (the dialog is for choosing it, not for each visit).
  await page.reload();
  await openSettings(page, 'graphics');
  await expect(group.getByRole('radio', { name: /^High/ })).toBeChecked();
  await expect(dialog).toBeHidden();
  // A preset stored while Ultra existed loads as High, quietly (and is rewritten as such).
  await page.evaluate(() => localStorage.setItem('simlab.settings.graphics', 'ultra'));
  await page.reload();
  await openSettings(page, 'graphics');
  await expect(group.getByRole('radio', { name: /^High/ })).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('simlab.settings.graphics'))).toBe('high');
  expect(errors).toEqual([]);
});

test('the hub over the city: nothing of it fetched under Low, fetched when Medium is chosen', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // Phase V-2: Low keeps the hub's floor as it was; the city is Medium's and up (the former High's,
  // renamed 2026-11-18).
  await page.addInitScript(() => localStorage.setItem('simlab.settings.graphics', 'low'));
  const fetched: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/hub-city/')) fetched.push(r.url());
  });
  const save = labSave([0, 0, 3], [0, 1.6, -6]);
  save.player.sceneId = 'simlab-hub';
  await page.addInitScript(
    (value) => localStorage.setItem('simlab.save.slot-1', value),
    JSON.stringify(save),
  );
  await page.goto('/');
  await menuContinue(page);
  await expectDebug(page, 'Scene', 'simlab-hub');
  await expectDebug(page, 'Phase', 'playing');
  await page.waitForTimeout(2000);
  expect(fetched).toEqual([]);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings' }).click();
  await settingsSection(page, 'graphics');
  await page.getByRole('group', { name: 'Graphics quality' }).getByLabel('Medium').check();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect.poll(() => fetched.some((url) => url.endsWith('Building_Large_2.gltf'))).toBe(true);
});

test('movement: auto-run by default (Shift walks), the view bob reduced; Hold Shift to run walks again and is kept', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // Clear the config's walking seed once (not on reload) so the game's own default shows.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('simlab.test.runCleared') !== null) return;
    sessionStorage.setItem('simlab.test.runCleared', '1');
    localStorage.removeItem('simlab.settings.runMode');
  });
  // In the Physics gallery by its hub door, looking along it: room ahead and behind.
  const errors = await continueFrom(
    page,
    labSave([HUB_DOOR.at[0] + 4, 0, 0], [HUB_DOOR.at[0] + 9, 1.4, 0]),
  );
  /** How far (m) the player goes holding `key` for 0.8 s, braking included. */
  const stride = async (key: string) => {
    const from = await position(page);
    await page.keyboard.down(key);
    await page.waitForTimeout(800);
    await page.keyboard.up(key);
    await page.waitForTimeout(1200); // stopped, a run's braking included
    const to = await position(page);
    return Math.hypot(to[0] - from[0], to[2] - from[2]);
  };
  const auto = await stride('w');

  await page.keyboard.press('Escape');
  await expectDebug(page, 'Phase', 'playing · paused');
  await page.getByRole('button', { name: 'Settings' }).click();
  await settingsSection(page, 'controls');
  const movement = page.getByRole('group', { name: 'Movement' });
  await expect(movement.getByLabel('Run automatically (hold Shift to walk)')).toBeChecked();
  const bob = page.getByRole('group', { name: 'View bob while moving' });
  await expect(bob.getByLabel('Reduced')).toBeChecked();
  await movement.getByLabel('Hold Shift to run').check();
  expect(await page.evaluate(() => localStorage.getItem('simlab.settings.runMode'))).toBe('hold');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.locator('.pause')).toBeHidden();

  const walked = await stride('s');
  // Run 4.5 m/s against walk 2.2 m/s (and a run brakes over a few steps): over twice as far.
  expect(walked).toBeGreaterThan(0.5);
  expect(auto).toBeGreaterThan(1.6 * walked);

  // Kept on reload.
  await page.reload();
  await openSettings(page, 'controls');
  await expect(
    page.getByRole('group', { name: 'Movement' }).getByLabel('Hold Shift to run'),
  ).toBeChecked();
  expect(errors).toEqual([]);
});
