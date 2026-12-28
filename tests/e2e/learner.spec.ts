import { expect, test, type Page } from '@playwright/test';
import { enterLab, openLab } from './nav';

/** No horizontal scrolling at the test viewport (1366×768, PROMPT_PHAN_2 A4.1). */
async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test('home "Hôm nay học gì?": suggestions, back home, continue the last lesson', async ({
  page,
}) => {
  await openLab(page);
  await expect(page.getByRole('heading', { name: 'Hôm nay học gì?' })).toBeVisible();
  await expect(page.locator('.home__subject')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Mở AI Teacher' })).toBeVisible();
  await expect(page.locator('.topbar .ai-status')).toBeVisible();
  // No continue button before any lesson.
  await expect(page.getByRole('button', { name: /Tiếp tục bài đang học/ })).toHaveCount(0);
  await expectNoHorizontalScroll(page);

  // Learning text is at least 15px; main buttons are at least 40px tall.
  const fontPx = await page
    .locator('.home__subtitle')
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(fontPx).toBeGreaterThanOrEqual(15);
  for (const name of [/phân tích đề/i, 'Tự dựng cảnh (không dùng AI)']) {
    const box = await page.getByRole('button', { name }).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
  }

  await page.getByRole('button', { name: 'Chuyển động thẳng đều · Vật lý' }).click();
  await expect(page.getByRole('region', { name: 'Khung mô phỏng' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hôm nay học gì?' })).toHaveCount(0);
  await expectNoHorizontalScroll(page);

  // The brand goes back to the launch page; the lab card leads to "Hôm nay học gì?" again.
  await page.getByRole('button', { name: 'Về trang chủ' }).click();
  await expect(page.getByRole('button', { name: /AI Teacher/ }).first()).toBeVisible();
  await enterLab(page);
  const resume = page.getByRole('button', { name: /Tiếp tục bài đang học/ });
  await expect(resume).toContainText('Chuyển động thẳng đều');
  await resume.click();
  // The dev server compiles the physics stage on first use (up to ~20 s on a busy machine).
  await expect(page.locator('.stage__hud-title')).toHaveText('Chuyển động thẳng đều', {
    timeout: 20_000,
  });
});

test('subject cards and the grade switch (Grade → Subject → Topic)', async ({ page }) => {
  await openLab(page);
  await page.getByRole('button', { name: /^Hóa học/ }).click();
  await expect(page.getByRole('radio', { name: 'Hóa học' })).toBeChecked();
  const library = page.getByRole('complementary', { name: 'Thư viện chủ đề' });
  await expect(library.getByRole('button', { name: 'Bảng tuần hoàn', exact: true })).toBeVisible();
  const grades = library.getByRole('radiogroup', { name: 'Lớp' });
  await expect(grades.getByRole('radio', { name: 'Tất cả' })).toBeChecked();
  for (const radio of await grades.getByRole('radio').all()) {
    const box = await radio.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
  }

  // Grade 10: physics topics under the textbook chapters, with lessons and the pending label.
  await page.getByRole('radio', { name: 'Vật lý' }).click();
  await grades.getByRole('radio', { name: 'Lớp 10' }).click();
  await expect(library).toContainText('Theo SGK Kết nối tri thức · Đang chờ giáo viên duyệt');
  const kinematics = library.locator('.tree__chapter', { hasText: 'Chương II. Động học' });
  await expect(
    kinematics.getByRole('button', { name: 'Chuyển động thẳng đều Bài 4–5, 7' }),
  ).toBeVisible();
  await expectNoHorizontalScroll(page);

  // Grade 12 physics starts with thermal physics; a search that finds nothing in the grade is no
  // dead end: "Xem tất cả" goes back to every topic.
  await grades.getByRole('radio', { name: 'Lớp 12' }).click();
  await expect(
    library.getByRole('button', { name: /^Nội năng, nhiệt độ và nhiệt lượng Bài 2–6/ }),
  ).toBeVisible();
  await library.getByRole('searchbox').fill('Chuyển động thẳng đều');
  await expect(library).toContainText('Không tìm thấy chủ đề phù hợp.');
  await library.getByRole('button', { name: 'Xem tất cả' }).click();
  await expect(grades.getByRole('radio', { name: 'Tất cả' })).toBeChecked();
  await expect(
    library.getByRole('button', { name: 'Chuyển động thẳng đều', exact: true }),
  ).toBeVisible();
});

test('the grade switch fits the narrowest library at the largest font, in English too', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'stemsim.layout',
      JSON.stringify({ state: { leftWidth: 200 }, version: 1 }),
    );
    localStorage.setItem(
      'stemsim.settings',
      JSON.stringify({ state: { locale: 'en', fontScale: 1.4 }, version: 2 }),
    );
  });
  await page.goto('/');
  await page.getByRole('button', { name: /Virtual Lab/ }).click();
  const grades = page.getByRole('radiogroup', { name: 'Grade' });
  await expect(grades.getByRole('radio', { name: 'Grade 10' })).toBeVisible();
  // Nothing spills out of the switch or out of an item (long names fold instead).
  const overflow = await grades.evaluate((el) =>
    [el, ...el.querySelectorAll('button')].map((n) => n.scrollWidth - n.clientWidth),
  );
  expect(Math.max(...overflow)).toBeLessThanOrEqual(0);
  for (const radio of await grades.getByRole('radio').all()) {
    const box = await radio.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
  }
  await expectNoHorizontalScroll(page);
});

test.describe('Basic / Advanced', () => {
  test('Basic is the default: key sliders, Đồ thị · Lời giải · Thử thách · Sổ ghi; Advanced adds the rest', async ({
    page,
  }) => {
    await openLab(page);
    await page.getByRole('button', { name: 'Ném xiên', exact: true }).click();
    const inspector = page.getByRole('complementary', { name: 'Bảng thuộc tính' });
    const mode = inspector.getByRole('radiogroup', { name: 'Chế độ hiển thị' });
    await expect(mode.getByRole('radio', { name: 'Cơ bản' })).toBeChecked();

    const bottom = page.getByRole('tablist', { name: 'Bảng đồ thị và lời giải' });
    await expect(bottom.getByRole('tab')).toHaveText(['Đồ thị', 'Lời giải', 'Thử thách', 'Sổ ghi']);
    await expect(inspector.getByText('Đối tượng', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Thước đo góc/ })).toHaveCount(0);
    const sliders = inspector.locator('.params input[type="range"]');
    // count() does not wait: let the sliders render first (slow under a full parallel run).
    await expect(sliders.first()).toBeVisible();
    const basicCount = await sliders.count();
    expect(basicCount).toBeGreaterThanOrEqual(3);
    expect(basicCount).toBeLessThanOrEqual(5);
    await expectNoHorizontalScroll(page);

    // The rest of the parameters are one click away.
    const more = inspector.getByRole('button', { name: /Thêm thông số/ });
    if ((await more.count()) > 0) {
      await more.click();
      await expect.poll(() => sliders.count()).toBeGreaterThan(basicCount);
    }

    await mode.getByRole('radio', { name: 'Nâng cao' }).click();
    await expect(bottom.getByRole('tab')).toHaveText([
      'Đồ thị',
      'Lời giải',
      'Thử thách',
      'Sổ ghi',
      'Quét tham số',
      'Số liệu',
    ]);
    await expect(inspector.getByText('Đối tượng', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Thước đo góc/ })).toBeVisible();
    await expectNoHorizontalScroll(page);

    // The choice is remembered.
    await page.reload();
    await enterLab(page);
    await page.getByRole('button', { name: 'Ném xiên', exact: true }).click();
    await expect(
      page
        .getByRole('complementary', { name: 'Bảng thuộc tính' })
        .getByRole('radio', { name: 'Nâng cao' }),
    ).toBeChecked();
  });
});

test('touch screens get 40px targets for icon buttons', async ({ browser }) => {
  const context = await browser.newContext({
    storageState: 'tests/e2e/storage-state.json',
    viewport: { width: 1366, height: 768 },
    hasTouch: true,
    isMobile: false,
  });
  const page = await context.newPage();
  await openLab(page);
  const coarse = await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches);
  test.skip(!coarse, 'this browser does not report a touch pointer');
  const box = await page.getByRole('button', { name: 'Cài đặt', exact: true }).boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
  await expectNoHorizontalScroll(page);
  await context.close();
});

test('learn by exploring: predict → observe, a challenge solved, progress and a badge', async ({
  page,
}) => {
  await openLab(page);
  // Ném ngang: its prediction lives in the lab (Rơi tự do's is a Science Studio lesson).
  const library = page.getByRole('complementary', { name: 'Thư viện chủ đề' });
  const topic = library.getByRole('button', { name: 'Ném ngang', exact: true });
  await topic.click();
  // Opened → "Đã mở" at once, in every subject; physics adds the steps still to do, in all three
  // simulations of the lesson. The row's "3D" mark is said first.
  await expect(topic).toHaveAccessibleDescription(
    'Có hình 3D. Đã mở — xong 1/9 bước, còn: 2 mô phỏng chưa mở, 3 dự đoán, 3 thử thách',
  );
  await expect(library.getByLabel('1/5 chủ đề đã mở')).toHaveText('1/5');
  // The visible tick and step count, not only the hidden description.
  await expect(library.locator('.tree__mark[data-state="opened"] svg')).toHaveCount(1);
  await expect(topic.locator('.tree__steps')).toHaveText('1/9');
  await page.getByRole('tab', { name: 'Thử thách' }).click();

  // Predict – observe – explain: the right answer is computed by the engine. Doubling v₀ leaves
  // the fall time t = √(2h₀/g) unchanged.
  const predict = page.getByRole('region', { name: 'Dự đoán trước' });
  const run = predict.getByRole('button', { name: 'Chạy để kiểm tra' });
  await expect(run).toBeDisabled();
  await predict.getByRole('radio', { name: 'Tăng 2 lần' }).click();
  await run.click();
  await expect(predict.getByRole('status')).toContainText('Kết quả khác với dự đoán');
  await expect(predict.getByRole('radio', { name: 'Không đổi' })).toHaveClass(/is-correct/);
  await expect(predict.getByRole('textbox', { name: 'Bạn giải thích thế nào?' })).toBeVisible();

  // Challenge: land 40 m away from h₀ = 45 m (scene default; app default g = 9,8 m/s² as in the
  // textbook, DEFAULT_GRAVITY) → v₀ = 40 / t.
  const challenge = page.getByRole('region', { name: /Thử thách: Ném trúng đích 40 m/ });
  await challenge.getByRole('button', { name: 'Bắt đầu thử thách' }).click();
  await expect(challenge).toContainText('Hiện tại');
  const v0 = page.getByRole('textbox', { name: /Vận tốc ban đầu/ });
  await v0.fill((40 / Math.sqrt((2 * 45) / 9.8)).toFixed(2));
  await v0.press('Enter');
  await expect(challenge.getByRole('status').last()).toContainText('Chính xác!');
  await expect(challenge).toContainText('Đã hoàn thành');

  // This simulation is done (opened + predicted + challenge) → its mark in the lesson's row; the
  // library still counts the two others. Badges on home.
  await expect(page.getByRole('tab', { name: 'Ném từ tháp' })).toHaveAccessibleDescription(
    /Đã làm xong dự đoán và thử thách$/,
  );
  await expect(topic.locator('.tree__steps')).toHaveText('3/9');
  // The brand goes back to the launch page; the lab card leads to "Hôm nay học gì?" again.
  await page.getByRole('button', { name: 'Về trang chủ' }).click();
  await expect(page.getByRole('button', { name: /AI Teacher/ }).first()).toBeVisible();
  await enterLab(page);
  await expect(page.getByText('Vượt thử thách')).toBeVisible();
  // Opening a topic earns no badge of its own (user decision 10/12/2026).
  await expect(page.getByText('Bước đầu tiên')).toHaveCount(0);
});

test('practice problem: a typed answer is checked without AI, then its simulation and hints open', async ({
  page,
}) => {
  await openLab(page);
  const library = page.getByRole('complementary', { name: 'Thư viện chủ đề' });
  await library.getByRole('button', { name: 'Ném ngang', exact: true }).click();
  await page.getByRole('tab', { name: 'Thử thách' }).click();
  const practice = page.getByRole('region', { name: 'Bài tập' });
  await expect(practice).toContainText('Bài 1/2');
  await expect(practice).toContainText('ném theo phương ngang từ độ cao 45 m');
  await expectNoHorizontalScroll(page);

  const time = practice.getByRole('textbox', { name: /^Thời gian rơi .*\(s\)$/ });
  const range = practice.getByRole('textbox', { name: 'Tầm xa (m)' });
  for (const target of [
    time,
    practice.getByRole('button', { name: 'Kiểm tra' }),
    practice.getByRole('button', { name: 'Bài sau' }),
  ]) {
    const box = await target.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
  }

  // h₀ = 45 m, v₀ = 15 m/s, g = 10 m/s² → 3 s and 45 m.
  await time.fill('3,0');
  await range.fill('54');
  await range.press('Enter');
  await expect(time).toHaveAccessibleDescription(/Đúng$/);
  await expect(range).toHaveAccessibleDescription(/Chưa đúng$/);

  // The problem opens with its own numbers; the solution tab starts with hints, answers hidden.
  await practice.getByRole('button', { name: 'Xem gợi ý' }).click();
  await expect(page.getByRole('tab', { name: 'Lời giải' })).toBeFocused();
  await expect(page.getByRole('button', { name: /Gợi ý 1/ })).toBeVisible();
  await expect(page.locator('.solution__answers')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: /Vận tốc ban đầu/ })).toHaveValue('15');

  // Back in the tab the card and the numbers are still there.
  await page.getByRole('tab', { name: 'Thử thách' }).click();
  await expect(time).toHaveValue('3,0');
  await range.fill('45');
  await range.press('Enter');
  await expect(practice).toContainText('Đúng rồi');
  await expect(practice).toContainText('Đã làm đúng');
  await practice.getByRole('button', { name: 'Xem mô phỏng' }).click();
  await expect(page.getByRole('button', { name: 'Chạy (Space)' })).toBeFocused();
  await expectNoHorizontalScroll(page);
});

test('a reminder to rest the eyes after ~45 minutes of continuous use', async ({ page }) => {
  // The clock stands still while a fast-forward runs the page's timers, so the start-up measurement,
  // which works until time has passed, would never end: this machine is already measured.
  await page.addInitScript(() => {
    localStorage.setItem(
      'stemsim.perf',
      JSON.stringify({
        state: { preference: 'auto', benchmark: { tier: 'medium' } },
        version: 1,
      }),
    );
  });
  await page.clock.install();
  await openLab(page);
  for (let m = 0; m < 45; m++) {
    await page.mouse.move(200 + (m % 5), 300);
    await page.clock.fastForward('01:00');
  }
  await page.mouse.move(250, 320);
  await expect(page.getByText('Bạn đã học khoảng 45 phút liên tục')).toBeVisible();
});
