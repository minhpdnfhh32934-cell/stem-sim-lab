import { expect, test } from '@playwright/test';
import { openTopic, openingRunOver } from './nav';

test.use({ viewport: { width: 1366, height: 768 } });

/**
 * SH12 Bài 3 (#255 round 5a): the lac operon off without lactose, on with it, and question 2 of
 * tr. 21 (on without lactose when lacI or the operator is damaged).
 */
test('lac operon: lactose, a damaged lacI, a damaged operator', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openTopic(page, 'Sinh học', 'Điều hòa biểu hiện gene: operon lac');
  await expect(page.locator('.stage__hud-title')).toHaveText(
    'Điều hòa biểu hiện gene: operon lac',
    { timeout: 20_000 },
  );
  const verdict = page.locator('.operon__verdict');
  await expect(verdict).toHaveText('Các gene cấu trúc không được phiên mã');
  await expect(page.locator('.operon__repressor')).toBeVisible();
  await openingRunOver(page);
  await expect(verdict).toHaveText('Các gene cấu trúc không được phiên mã');
  await page.screenshot({ path: testInfo.outputPath('off.png') });

  const lactose = page.getByRole('radiogroup', { name: 'Lactose trong môi trường' });
  await lactose.getByRole('radio', { name: 'Có', exact: true }).click();
  // It plays on another state too: transcribed once RNA polymerase is on its way.
  await expect(verdict).toHaveText('Các gene cấu trúc không được phiên mã');
  await openingRunOver(page);
  await expect(verdict).toHaveText('Các gene cấu trúc được phiên mã');
  await expect(page.locator('.operon__enzymes li')).toHaveCount(3);
  await page.screenshot({ path: testInfo.outputPath('on.png') });

  await lactose.getByRole('radio', { name: 'Không có' }).click();
  await page
    .getByRole('radiogroup', { name: 'Vùng vận hành O' })
    .getByRole('radio', { name: 'Bị hỏng' })
    .click();
  await openingRunOver(page);
  await expect(verdict).toHaveText('Các gene cấu trúc được phiên mã');
  await expect(page.locator('.operon__reason')).toContainText('Vùng O bị hỏng');

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

/**
 * SH12 Bài 10–12 (#255 round 5b): Morgan's reciprocal cross (Hình 10.2b), the female testcross
 * (41,5 % : 8,5 %, Hình 11.2), question 2 of tr. 59, a translocation, Down syndrome in humans.
 */
test('heredity: X-linked cross, linkage, chromosome mutations', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openTopic(page, 'Sinh học', 'Di truyền giới tính và liên kết với giới tính');
  await expect(page.locator('.heredity__cross')).toHaveText('♀ XᴬXᴬ × ♂ XᵃY', {
    timeout: 20_000,
  });
  await page.getByRole('button', { name: 'Lai nghịch: F1 × F1' }).click();
  await openingRunOver(page);
  await expect(page.locator('.heredity__result li')).toHaveCount(4);
  await expect(page.locator('.heredity__note')).toContainText('1 : 1');
  await page.screenshot({ path: testInfo.outputPath('sexlinked.png') });

  await openTopic(page, 'Sinh học', 'Liên kết gene và hoán vị gene');
  await expect(page.locator('.bar-list__row')).toHaveCount(4, { timeout: 20_000 });
  await openingRunOver(page);
  await expect(page.locator('.bar-list__value').first()).toHaveText('41,5 %');
  await expect(page.locator('.heredity__verdict')).toContainText('17 %');
  await page.screenshot({ path: testInfo.outputPath('linkage.png') });
  await page.getByRole('radio', { name: 'Câu 2 tr. 59' }).click();
  await expect(page.locator('.heredity__verdict')).toContainText('94');
  await expect(page.locator('.heredity__verdict')).toContainText('1.566');

  await openTopic(page, 'Sinh học', 'Đột biến nhiễm sắc thể');
  await page.getByRole('radio', { name: 'Chuyển đoạn' }).click();
  await openingRunOver(page);
  await expect(page.getByText(/Sau: 123defg · abc456/)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('translocation.png') });
  await page.getByRole('radio', { name: 'Đột biến số lượng' }).click();
  await expect(page.locator('.heredity__cross').first()).toContainText('2n = 46 → 47');
  await page.getByRole('radio', { name: 'Hội chứng Down' }).click();
  await expect(page.locator('.bar-list__row')).toHaveCount(7);
  await page.screenshot({ path: testInfo.outputPath('down.png') });

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

/** SH12 Bài 19, 22 (#255 round 5c): Bảng 19.1 and the Cretaceous of Bảng 22.1. */
test('evolution: cytochrome C and the geological timescale', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openTopic(page, 'Sinh học', 'Bằng chứng tiến hóa và lịch sử sự sống');
  await expect(page.locator('.bar-list__row')).toHaveCount(8, { timeout: 20_000 });
  await page.screenshot({ path: testInfo.outputPath('cytochrome.png') });
  await page.getByRole('radio', { name: 'Các đại địa chất' }).click();
  // From the oldest period up to the one the lesson opens on.
  await expect(page.locator('.evo-detail__name')).toHaveText('Archean (Thái cổ)');
  await openingRunOver(page);
  await expect(page.locator('.evo-detail__name')).toHaveText('Cretaceous (Phấn trắng)');
  await page.getByRole('button', { name: 'Cambrian' }).click();
  await expect(page.locator('.evo-detail__name')).toHaveText('Cambrian');
  await expect(page.locator('.evo-detail__event')).toContainText('dây sống');
  await page.screenshot({ path: testInfo.outputPath('timescale.png') });

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

/** SH12 Bài 23, 29 (#255 round 5d): the tolerance example and the pyramids of Hình 29.6. */
test('ecology: tolerance limits and ecological pyramids', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openTopic(page, 'Sinh học', 'Môi trường và các nhân tố sinh thái');
  await expect(page.locator('.eco-zone')).toContainText('Khoảng thuận lợi', { timeout: 20_000 });
  await openingRunOver(page);
  await expect(page.locator('.eco-zone')).toContainText('Khoảng thuận lợi');
  const t = page.getByRole('textbox', { name: /Nhiệt độ môi trường/ });
  await t.fill('45');
  await t.press('Enter');
  await expect(page.locator('.eco-zone')).toContainText('ngừng quang hợp');
  await page.screenshot({ path: testInfo.outputPath('tolerance.png') });

  await openTopic(
    page,
    'Sinh học',
    'Trao đổi vật chất và chuyển hóa năng lượng trong hệ sinh thái',
  );
  await expect(page.locator('.eco-pyramid__row')).toHaveCount(4, { timeout: 20_000 });
  await openingRunOver(page);
  await expect(page.locator('.eco-efficiency li')).toHaveCount(3);
  await expect(page.locator('.eco-efficiency li').last()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('pyramid.png') });
  await page
    .getByRole('combobox', { name: 'Tháp sinh thái (Hình 29.6)' })
    .selectOption({ label: 'Tháp số lượng: Rừng ôn đới (mùa hè)' });
  await expect(page.locator('.eco-shape')).toContainText('dạng ngược');

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
