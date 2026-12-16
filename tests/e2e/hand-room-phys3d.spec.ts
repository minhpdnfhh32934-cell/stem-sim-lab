import { expect, test } from '@playwright/test';

// The hand test room (dev server only), with the mouse as the hand: no camera, no models.
test('the mouse lifts a cube in the hand test room, and "Đặt lại" starts again', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?dev=room');
  const view = page.getByRole('img', { name: /^Bàn thí nghiệm 3D/ });
  await expect(view.locator('canvas')).toBeVisible({ timeout: 40_000 });
  await expect(page.getByRole('button', { name: 'Dùng tay (camera)' })).toBeVisible();

  const box = await view.boundingBox();
  if (!box) throw new Error('no view');
  // The blue cube, at the mouse's own depth.
  const x = box.x + 0.23 * box.width;
  const lifted = page.getByText('Nhấc một vật lên cao (đã xong)');
  await expect(async () => {
    await page.mouse.move(x, box.y + 0.66 * box.height);
    await page.mouse.down();
    // Long enough for a frame of software WebGL at each place.
    await page.waitForTimeout(600);
    await page.mouse.move(x, box.y + 0.25 * box.height, { steps: 5 });
    await page.waitForTimeout(600);
    await page.mouse.up();
    await expect(lifted).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 40_000 });

  await page.getByRole('button', { name: 'Đặt lại' }).click();
  await expect(lifted).toHaveCount(0);
  expect(errors).toEqual([]);
});
