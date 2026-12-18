import { expect, test } from '@playwright/test';
import { openLab } from './nav';

declare const process: { env: Record<string, string | undefined> };

/**
 * SimLab 3D (docs/GAME.md), carried over from the bench spec written after PR #198: the library's
 * "SimLab 3D" button (under "Science Studio") opens the game over the app, in Vietnamese, with
 * single player and LAN rooms (chat only, no voice: #339); the game's own "Về SimLab" (its main
 * menu; no bar above the game since 02/12/2026) closes it.
 * WebGL runs in software (SwiftShader) so the game's menu comes up on a runner without a GPU.
 * Every test that opens the game is in this file: they then run one after the other. Two games drawn
 * in software at once took each other past the 60 s limit on CI (17/12/2026; alone 32–43 s).
 */
test.use({
  launchOptions: {
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      // The last test's camera: Chromium's test pattern, as in hand-camera.spec.ts.
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  },
  permissions: ['camera'],
});

test('SimLab 3D opens over the lab, rooms without voice, and closes back to the lab', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // The game's plain menu background, not the live rooftop scene: drawn in software it kept the
  // page so busy that a click on the way back never went through (CI of #343, 19/11/2026). This
  // spec checks the dialog, not the menu's look.
  await page.addInitScript(() => {
    localStorage.setItem('simlab.settings.menuBackground', 'default');
  });
  await openLab(page);
  await page
    .getByRole('complementary', { name: 'Thư viện chủ đề' })
    .getByRole('button', { name: /^SimLab 3D/ })
    .click();
  const dialog = page.getByRole('dialog', { name: 'SimLab 3D' });
  await expect(dialog).toBeVisible();
  // No bar above the game (user decision 02/12/2026): SimLab draws no button of its own there,
  // and no "Bản thử nghiệm" label or note (the released game, user decision 13/11/2026).
  await expect(dialog.getByRole('button')).toHaveCount(0);
  await expect(dialog.getByText('Bản thử nghiệm')).toHaveCount(0);
  await expect(dialog.getByText(/đang chờ giáo viên duyệt/)).toHaveCount(0);
  const game = page.frameLocator('iframe[title="Trò chơi SimLab 3D"]');
  // The game's own menu, in the app's language (its first visit).
  await expect(game.getByRole('button', { name: 'Chơi', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  // The desktop copy keeps the trailer (#402: only the APK leaves it out).
  await expect(game.getByRole('button', { name: /Xem video giới thiệu/ })).toBeVisible();
  await game.getByRole('button', { name: 'Chơi', exact: true }).click();
  await expect(game.getByText('Chơi đơn').first()).toBeVisible();
  // LAN rooms inside SimLab (#339): the Multiplayer card is back, chat only (no voice). In a
  // plain browser there is no SimLab room server, and the card says so (never a fake room).
  await expect(game.getByRole('button', { name: /Chơi đơn/ })).toBeVisible();
  const multi = game.getByRole('button', { name: /Chơi nhiều người/ });
  await expect(multi).toBeVisible();
  await expect(multi).toContainText('Chat bằng Enter');
  await expect(multi).not.toContainText('giữ V để nói');
  await expect(multi).toContainText('Máy chủ phòng chưa chạy');
  // Back to the game's main menu the way a learner does, then its "Về SimLab".
  await game.getByRole('button', { name: 'Quay lại', exact: true }).click();
  await game.getByRole('button', { name: 'Về SimLab' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('iframe[title="Trò chơi SimLab 3D"]')).toHaveCount(0);
  // Back in the lab: its home page is still there under the closed game.
  await expect(page.getByRole('heading', { name: 'Hôm nay học gì?' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the Android copy has no trailer, so the game hides its button (#402)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('simlab.settings.menuBackground', 'default');
  });
  await openLab(page);
  // What android.ts marks on the APK: a browser never reports the Android channel.
  await page.evaluate(() => {
    document.documentElement.dataset.platform = 'android';
  });
  await page
    .getByRole('complementary', { name: 'Thư viện chủ đề' })
    .getByRole('button', { name: /^SimLab 3D/ })
    .click();
  const game = page.frameLocator('iframe[title="Trò chơi SimLab 3D"]');
  await expect(game.getByRole('button', { name: 'Chơi', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(game.getByRole('button', { name: 'Về SimLab' })).toBeVisible();
  // The button is still built, only hidden (its dialog never opens an empty player).
  const trailer = game.locator('.menu-promo-open');
  await expect(trailer).toHaveCount(1);
  await expect(trailer).toBeHidden();
  expect(errors).toEqual([]);
});

test('SimLab 3D: the camera shows over the game, and closing the game turns it off', async ({
  page,
}) => {
  test.setTimeout(120_000); // the game, then the camera: the waits below are longer than 60 s
  await page.addInitScript(() => {
    localStorage.setItem('simlab.settings.menuBackground', 'default');
    const cameras: MediaStreamTrack[] = [];
    Object.assign(window, { cameras });
    const media = navigator.mediaDevices;
    const open = media.getUserMedia.bind(media);
    media.getUserMedia = async (constraints) => {
      const stream = await open(constraints);
      cameras.push(...stream.getTracks());
      return stream;
    };
  });
  await openLab(page);
  await page
    .getByRole('complementary', { name: 'Thư viện chủ đề' })
    .getByRole('button', { name: /^SimLab 3D/ })
    .click();
  const game = page.frameLocator('iframe[title="Trò chơi SimLab 3D"]');
  await expect(game.getByRole('button', { name: 'Về SimLab' })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.hand-panel')).toHaveCount(0);
  // The built game offers the hands: its controls list names the signs.
  await game.getByRole('button', { name: 'Điều khiển', exact: true }).click();
  await expect(game.getByRole('heading', { name: /^Bằng tay qua camera/ })).toBeVisible();
  await game.getByRole('button', { name: 'Đóng', exact: true }).click();
  // What the button in the game's pause menu calls; a new game takes too long in software WebGL.
  await page.evaluate(() => {
    (window as unknown as { simlabGame: { hand: { start: () => void } } }).simlabGame.hand.start();
  });
  const dialog = page.getByRole('dialog', { name: 'SimLab 3D' });
  await expect(dialog.getByText('Camera đang bật')).toBeVisible({ timeout: 60_000 });
  const box = await dialog.getByRole('button', { name: 'Tắt camera' }).boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
  // The first start in a session: a practice of the signs first, with a full-size way past it.
  await expect(
    dialog.getByText('Làm quen trước khi chơi · bước 1/4', { exact: true }),
  ).toBeVisible();
  const skip = await dialog.getByRole('button', { name: 'Bỏ qua' }).boundingBox();
  expect(skip?.height ?? 0).toBeGreaterThanOrEqual(40);
  const cameras = () =>
    page.evaluate(() =>
      (window as unknown as { cameras: MediaStreamTrack[] }).cameras.map((c) => c.readyState),
    );
  expect(await cameras()).toEqual(['live']);
  await game.getByRole('button', { name: 'Về SimLab' }).click();
  await expect(dialog).toBeHidden();
  expect(await cameras()).toEqual(['ended']);
});
