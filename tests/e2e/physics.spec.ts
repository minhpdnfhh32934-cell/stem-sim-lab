import { expect, test, type Page } from '@playwright/test';
import { openLab } from './nav';

/**
 * Every physics topic opens without a page error, fits 1366×768 without horizontal scrolling
 * and shows its own title. A new topic appends its [library name, stage title] here; the first
 * test fails until it does.
 */
const TOPICS: readonly (readonly [string, string])[] = [
  ['Chuyển động thẳng đều', 'Chuyển động thẳng đều'],
  ['Chuyển động thẳng biến đổi đều', 'Chuyển động thẳng biến đổi đều'],
  ['Rơi tự do', 'Rơi tự do và ném thẳng đứng'],
  ['Ném ngang', 'Ném ngang'],
  ['Ném xiên', 'Ném xiên'],
  ['Tổng hợp và phân tích lực', 'Tổng hợp và phân tích lực'],
  ['Các định luật Newton', 'Các định luật Newton'],
  ['Định luật III Newton', 'Định luật III Newton'],
  ['Trọng lực và lực căng dây', 'Trọng lực và lực căng dây'],
  ['Mặt phẳng nghiêng', 'Mặt phẳng nghiêng'],
  ['Ròng rọc – dây nối', 'Ròng rọc – dây nối'],
  ['Lò xo (định luật Hooke)', 'Lò xo – định luật Hooke'],
  ['Lực cản của chất lưu', 'Lực cản của chất lưu'],
  ['Moment lực và cân bằng vật rắn', 'Moment lực và cân bằng vật rắn'],
  ['Áp suất chất lỏng', 'Áp suất chất lỏng'],
  ['Công, công suất và hiệu suất', 'Công, công suất và hiệu suất'],
  ['Bảo toàn cơ năng', 'Bảo toàn cơ năng'],
  ['Va chạm đàn hồi và va chạm mềm', 'Va chạm đàn hồi và va chạm mềm'],
  ['Con lắc lò xo', 'Con lắc lò xo'],
  ['Con lắc đơn', 'Con lắc đơn'],
  ['Dao động cưỡng bức và cộng hưởng', 'Dao động cưỡng bức và cộng hưởng'],
  ['Chuyển động tròn đều', 'Chuyển động tròn đều'],
  ['Sóng cơ: sóng ngang, sóng dọc', 'Sóng cơ: sóng ngang, sóng dọc'],
  ['Sóng điện từ', 'Sóng điện từ'],
  ['Giao thoa sóng hai nguồn', 'Giao thoa sóng hai nguồn'],
  ['Sóng dừng trên dây', 'Sóng dừng trên dây'],
  ['Họa âm và chuỗi Fourier', 'Họa âm và chuỗi Fourier'],
  ['Điện trường của điện tích điểm', 'Điện trường của điện tích điểm'],
  ['Thế năng điện. Điện thế', 'Thế năng điện. Điện thế'],
  ['Tụ điện', 'Tụ điện'],
  ['Cường độ dòng điện', 'Cường độ dòng điện'],
  ['Mạch điện một chiều', 'Mạch điện một chiều'],
  ['Cấu trúc của chất và sự chuyển thể', 'Cấu trúc của chất và sự chuyển thể'],
  ['Nội năng, nhiệt độ và nhiệt lượng', 'Nội năng, nhiệt độ và nhiệt lượng'],
  ['Mô hình động học phân tử chất khí', 'Mô hình động học phân tử chất khí'],
  ['Các định luật của khí lí tưởng', 'Các định luật của khí lí tưởng'],
  ['Từ trường và đường sức từ', 'Từ trường và đường sức từ'],
  ['Lực từ và cảm ứng từ', 'Lực từ và cảm ứng từ'],
  ['Cảm ứng điện từ và máy phát điện xoay chiều', 'Cảm ứng điện từ và máy phát điện xoay chiều'],
  ['Ứng dụng hiện tượng cảm ứng điện từ', 'Ứng dụng hiện tượng cảm ứng điện từ'],
  ['Điện từ trường và mô hình sóng điện từ', 'Điện từ trường và mô hình sóng điện từ'],
  ['Hạt nhân và năng lượng liên kết', 'Hạt nhân và năng lượng liên kết'],
  ['Hiện tượng phóng xạ', 'Hiện tượng phóng xạ'],
  ['Công nghiệp hạt nhân', 'Công nghiệp hạt nhân'],
  ['Định luật II Kepler', 'Định luật II Kepler'],
];

/** Descriptive lessons run as guided lessons (#255): a lesson frame, no simulation. */
const GUIDED = new Set([
  'Cấu trúc của chất và sự chuyển thể',
  'Mô hình động học phân tử chất khí',
  'Từ trường và đường sức từ',
  'Ứng dụng hiện tượng cảm ứng điện từ',
  'Điện từ trường và mô hình sóng điện từ',
  'Công nghiệp hạt nhân',
]);

async function openPhysicsLibrary(page: Page) {
  await openLab(page);
  await page.getByRole('radio', { name: 'Vật lý' }).click();
  return page.getByRole('complementary', { name: 'Thư viện chủ đề' });
}

test('the physics library lists exactly the topics below', async ({ page }) => {
  const library = await openPhysicsLibrary(page);
  await expect(library.locator('.tree__topic-title')).toHaveText(TOPICS.map(([name]) => name));
});

for (const [name, title] of TOPICS) {
  test(`${name}: opens without errors, fits 1366×768, shows its title`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const library = await openPhysicsLibrary(page);
    await library.getByRole('button', { name, exact: true }).click();
    if (GUIDED.has(name)) {
      await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByRole('region', { name: 'Khung bài học' })).toBeVisible();
    } else {
      // The dev server compiles a scene's chunk on first use (up to ~20 s on a busy machine).
      await expect(page.locator('.stage__hud-title')).toHaveText(title, { timeout: 20_000 });
      await expect(page.getByRole('region', { name: 'Khung mô phỏng' })).toBeVisible();
    }
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test('a lesson with several simulations: each one opens from the row over the stage (#454)', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const library = await openPhysicsLibrary(page);
  const lesson = library.getByRole('button', { name: 'Rơi tự do', exact: true });
  await lesson.click();
  const row = page.getByRole('tablist', { name: 'Các mô phỏng của bài' });
  const title = page.locator('.stage__hud-title');
  await expect(title).toHaveText('Rơi tự do và ném thẳng đứng', { timeout: 20_000 });
  const names = [
    'Thả rơi',
    'Đo g bằng cổng quang',
    'Không khí và chân không',
    'Thước rơi',
    'Quả tạ qua vạch màu',
    'Hai quả tạ rơi',
  ];
  await expect(row.getByRole('tab')).toHaveText(names);

  // Back to the first one at the end.
  for (const name of [...names.slice(1), 'Thả rơi']) {
    const before = await title.textContent();
    const tab = row.getByRole('tab', { name });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(title).toBeVisible({ timeout: 20_000 });
    expect(await title.textContent()).not.toBe(before);
    await expect(page.locator('.stage').getByRole('alert')).toHaveCount(0);
    // The library still shows which lesson this is.
    await expect(lesson).toHaveAttribute('aria-current', 'true');
    // Its own row: above the picture, never on it.
    const rowBox = await row.boundingBox();
    const stage = await page.locator('.stage').boundingBox();
    expect((rowBox?.y ?? 0) + (rowBox?.height ?? 0)).toBeLessThanOrEqual((stage?.y ?? 0) + 1);
    expect((await tab.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(39.5);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  }

  // fluidFall from the library uses its own row; both new scenes open there.
  await library.getByRole('button', { name: 'Lực cản của chất lưu', exact: true }).click();
  await expect(title).toHaveText('Lực cản của chất lưu', { timeout: 20_000 });
  const fluidNames = ['Rơi trong chất lưu', 'Quả bóng nổi', 'Diều trong gió'];
  await expect(row.getByRole('tab')).toHaveText(fluidNames);
  await row.getByRole('tab', { name: 'Quả bóng nổi', exact: true }).click();
  await expect(title).toHaveText('Quả bóng nổi trong bể nước', { timeout: 20_000 });
  await row.getByRole('tab', { name: 'Diều trong gió', exact: true }).click();
  await expect(title).toHaveText('Diều đứng yên trong gió', { timeout: 20_000 });

  // The same fluidFall link from freeFall must keep the freeFall row context.
  await library.getByRole('button', { name: 'Rơi tự do', exact: true }).click();
  await expect(row.getByRole('tab')).toHaveText(names);
  await row.getByRole('tab', { name: 'Không khí và chân không', exact: true }).click();
  await expect(title).toHaveText('Lực cản của chất lưu', { timeout: 20_000 });
  await expect(row.getByRole('tab')).toHaveText(names);

  // A search finds a simulation that is no library topic, and opens it in its lesson's row.
  await library.getByRole('searchbox').fill('cổng quang');
  await library.getByRole('button', { name: 'Đo gia tốc rơi tự do', exact: true }).click();
  await expect(row.getByRole('tab', { name: 'Đo g bằng cổng quang' })).toHaveAttribute(
    'aria-selected',
    'true',
    { timeout: 20_000 },
  );
  expect(errors).toEqual([]);
});

test('the Ném ngang row opens the tower, drone parcel and table-edge scenes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const library = await openPhysicsLibrary(page);
  const lesson = library.getByRole('button', { name: 'Ném ngang', exact: true });
  await lesson.click();
  const row = page.getByRole('tablist', { name: 'Các mô phỏng của bài' });
  const title = page.locator('.stage__hud-title');
  const entries = [
    ['Ném từ tháp', 'Ném ngang'],
    ['Drone thả hàng', 'Drone thả hàng'],
    ['Bi lăn khỏi mép bàn', 'Bi lăn khỏi mép bàn'],
  ] as const;
  await expect(row.getByRole('tab')).toHaveText(entries.map(([name]) => name));
  for (const [name, expectedTitle] of entries) {
    const tab = row.getByRole('tab', { name });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(title).toHaveText(expectedTitle, { timeout: 20_000 });
    await expect(page.locator('.stage').locator('canvas')).toBeVisible();
    await expect(page.locator('.stage').getByRole('alert')).toHaveCount(0);
    await expect(lesson).toHaveAttribute('aria-current', 'true');
  }
  expect(errors).toEqual([]);
});

test('phase portraits (#54 item 3): the phase circle of the spring, the phase space of the pendulum', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const library = await openPhysicsLibrary(page);
  await library.getByRole('button', { name: 'Con lắc lò xo', exact: true }).click();
  await expect(page.locator('.stage__hud-title')).toHaveText('Con lắc lò xo', { timeout: 20_000 });
  await page.getByRole('tab', { name: 'Đồ thị' }).click();
  await page.getByRole('button', { name: 'Chạy (Space)' }).first().click();
  await page.waitForTimeout(1200);
  await page.getByRole('radio', { name: 'Vòng tròn pha' }).click();
  const circle = page.getByRole('img', { name: 'Vòng tròn pha: −v/ω (m) theo x (m)' });
  await expect(circle).toBeVisible();
  expect((await circle.boundingBox())?.height ?? 0).toBeGreaterThan(100);
  await page.screenshot({ path: 'test-results/phase-circle.png' });

  await library.getByRole('button', { name: 'Con lắc đơn', exact: true }).click();
  await expect(page.locator('.stage__hud-title')).toHaveText('Con lắc đơn', { timeout: 20_000 });
  await page.getByRole('tab', { name: 'Đồ thị' }).click();
  await page.getByRole('button', { name: 'Chạy (Space)' }).first().click();
  await page.waitForTimeout(1200);
  await page.getByRole('radio', { name: 'Không gian pha' }).click();
  await expect(
    page.getByRole('img', { name: 'Không gian pha: ω (rad/s) theo α (rad)' }),
  ).toBeVisible();
  await expect(page.getByText('Đường phân cách (E = 2mgL)')).toBeVisible();
  await page.screenshot({ path: 'test-results/phase-pendulum.png' });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('five seconds after a run ends, a line gives the result and a card says why (#454)', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const library = await openPhysicsLibrary(page);
  await library.getByRole('button', { name: 'Ném xiên', exact: true }).click();
  await expect(page.locator('.stage__hud-title')).toHaveText('Ném xiên', { timeout: 20_000 });
  await page.locator('.stage__view-switch').getByRole('radio', { name: '2D' }).click();
  await page.getByRole('button', { name: 'Chạy (Space)' }).first().click();
  await expect(page.locator('.stage__hud')).toContainText('Kết thúc', { timeout: 20_000 });
  const card = page.locator('.scene-explanation');
  await page.waitForTimeout(2000);
  await expect(card).toBeHidden();
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toContainText('Tầm xa');
  const line = await card.boundingBox();
  expect(line?.height).toBeLessThan(64);
  await card.getByRole('button', { name: 'Vì sao?' }).click();
  await expect(card.locator('.solution__steps .katex').first()).toBeVisible();

  // Inside the stage, clear of the controls over it.
  const stage = await page.locator('.stage').boundingBox();
  const box = await card.boundingBox();
  if (!stage || !box) throw new Error('no stage or card');
  expect(box.x + box.width).toBeLessThanOrEqual(stage.x + stage.width);
  expect(box.y + box.height).toBeLessThanOrEqual(stage.y + stage.height);

  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  expect(errors).toEqual([]);
});
