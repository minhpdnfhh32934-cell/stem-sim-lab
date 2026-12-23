import { expect, test, type Page } from '@playwright/test';
import { openLab, openStudioFromLab } from './nav';

/**
 * Small screens (plan #364, user decision 30/11/2026): below 1100 px the stage takes the whole
 * width and the library and the Inspector open as drawers from the top bar. Phones in portrait
 * and landscape and a tablet must not scroll sideways, and a lesson must open and run. Plan #402
 * adds touch sizes (a tablet and a wide phone in landscape), the other screens at 748×360 and
 * the Android copy's rotate notice.
 */
const SIZES = [
  { name: 'phone-portrait', width: 390, height: 844 },
  { name: 'phone-landscape', width: 844, height: 390 },
  { name: 'tablet-portrait', width: 820, height: 1180 },
] as const;

const library = (page: Page) => page.getByRole('complementary', { name: 'Thư viện chủ đề' });
const libraryToggle = (page: Page) => page.getByRole('button', { name: 'Thư viện chủ đề' });
const inspectorToggle = (page: Page) =>
  page.getByRole('button', { name: 'Thuộc tính và Thẻ Khoa học' });

/** The top bar's last two buttons: they fell off a phone's screen first (08/12/2026). */
const barEnds = (page: Page) => [
  page.locator('.topbar').getByRole('button', { name: /^Tệp/ }),
  page.locator('.topbar').getByRole('button', { name: 'Cài đặt', exact: true }),
];

async function sidewaysOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

for (const size of SIZES) {
  test(`${size.name} ${size.width}×${size.height}: drawers, a lesson, no sideways scrolling`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await openLab(page);
    await page.getByRole('radio', { name: 'Vật lý' }).click();

    // The library is a drawer: closed until its button opens it; a topic closes it again.
    await expect(library(page)).toHaveCount(0);
    await libraryToggle(page).click();
    await expect(libraryToggle(page)).toHaveAttribute('aria-pressed', 'true');
    // A lesson without a row of simulations: lessons with one (Ném xiên since #454) keep the row
    // over the stage, checked by "a lesson with several simulations" below.
    await library(page).getByRole('button', { name: 'Chuyển động tròn đều', exact: true }).click();
    await expect(library(page)).toHaveCount(0);

    await expect(page.locator('.stage')).toBeVisible();
    const stage = await page.locator('.stage').boundingBox();
    const panel = await page.locator('.bottom-panel').boundingBox();
    if (size.width > size.height && size.height <= 520) {
      // A phone in landscape: the bottom panel stands beside the stage at full height (under it,
      // a chart kept about 70 px); the stage gets the height instead.
      expect(panel?.x ?? 0).toBeGreaterThanOrEqual((stage?.x ?? 0) + (stage?.width ?? 0) - 1);
      expect(stage?.width ?? 0).toBeGreaterThan(size.width * 0.5);
      expect(stage?.height ?? 0).toBeGreaterThan(size.height * 0.6);
      expect(panel?.height ?? 0).toBeGreaterThan(size.height * 0.7);
    } else {
      expect(stage?.width ?? 0).toBeGreaterThan(size.width * 0.9);
    }
    expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
    // `.shell` clips what is too wide, so the page cannot tell: look at the bar's ends.
    for (const button of barEnds(page)) await expect(button).toBeInViewport({ ratio: 1 });

    // The Inspector drawer holds the parameters and the Science Card; Esc closes it.
    await inspectorToggle(page).click();
    await expect(page.locator('.shell__drawer--right .science-card')).toBeVisible();
    await page.screenshot({ path: info.outputPath(`${size.name}-inspector.png`) });
    await page.keyboard.press('Escape');
    await expect(page.locator('.shell__drawer')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`${size.name}.png`) });
  });
}

test.describe('a phone in landscape, by touch', () => {
  // Touch makes every button a 40 px target: the full top bar needed ~840 px with a lesson open,
  // so on a 748 px phone Tệp and Settings fell off the screen (08/12/2026).
  test.use({ viewport: { width: 748, height: 360 }, hasTouch: true });

  test('748×360 with a lesson open: Tệp and Settings on screen, the hidden buttons in Tệp', async ({
    page,
  }) => {
    await openLab(page);
    await page.getByRole('radio', { name: 'Vật lý' }).click();
    await libraryToggle(page).click();
    // The library's head no longer fills the drawer: a topic shows without scrolling.
    await expect(library(page).locator('.tree__topic--button').first()).toBeInViewport();
    await library(page).getByRole('button', { name: 'Ném xiên', exact: true }).click();
    await expect(page.locator('.stage')).toBeVisible();
    for (const button of barEnds(page)) await expect(button).toBeInViewport({ ratio: 1 });

    // Undo / redo, search, theme and presentation left the bar for the Tệp menu.
    await expect(page.locator('.topbar').getByRole('button', { name: /^Hoàn tác/ })).toBeHidden();
    await barEnds(page)[0]!.click();
    const menu = page.getByRole('menu');
    await expect(menu.getByRole('menuitem', { name: 'Hoàn tác' })).toBeVisible();
    await menu.getByRole('menuitem', { name: 'Chế độ trình chiếu' }).click();
    await expect(page.locator('.shell[data-presentation]')).toHaveCount(1);
  });
});

/** The row of a lesson's simulations (#454) scrolls inside itself, never the page. */
for (const size of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 748, height: 360 },
]) {
  test.describe(`${size.width}×${size.height}, by touch: a lesson with several simulations`, () => {
    test.use({ viewport: size, hasTouch: true });

    test('the row stands over the stage and its last simulation can be reached', async ({
      page,
    }, info) => {
      await openLab(page);
      await page.getByRole('radio', { name: 'Vật lý' }).click();
      await libraryToggle(page).click();
      await library(page).getByRole('button', { name: 'Rơi tự do', exact: true }).click();
      const row = page.getByRole('tablist', { name: 'Các mô phỏng của bài' });
      await expect(row).toBeVisible({ timeout: 20_000 });
      const title = page.locator('.stage__hud-title');
      await expect(title).toBeVisible({ timeout: 20_000 });

      const last = row.getByRole('tab').last();
      await last.click();
      await expect(last).toHaveAttribute('aria-selected', 'true');
      await expect(title).toBeVisible({ timeout: 20_000 });
      // Whole, but for the part of a pixel that a scroll position rounds away.
      await expect(last).toBeInViewport({ ratio: 0.99 });

      const rowBox = await row.boundingBox();
      const stage = await page.locator('.stage').boundingBox();
      const timeline = await page.locator('.timeline').boundingBox();
      expect((rowBox?.y ?? 0) + (rowBox?.height ?? 0)).toBeLessThanOrEqual((stage?.y ?? 0) + 1);
      expect(stage?.height ?? 0).toBeGreaterThan(120);
      expect((stage?.y ?? 0) + (stage?.height ?? 0)).toBeLessThanOrEqual((timeline?.y ?? 0) + 1);
      for (const tab of await row.getByRole('tab').all())
        expect((await tab.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(39.5);
      expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
      for (const button of barEnds(page)) await expect(button).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: info.outputPath('lesson-sims.png') });

      // Five seconds after the end one line gives the result, beside the 3D / 2D switch, not over it.
      await page.locator('.timeline button').first().click();
      const result = page.locator('.scene-explanation');
      await expect(result).toBeVisible({ timeout: 30_000 });
      const line = await result.boundingBox();
      const view = await page.locator('.stage__view-switch').boundingBox();
      expect((view?.y ?? 0) + (view?.height ?? 0)).toBeLessThanOrEqual((line?.y ?? 0) + 1);
      await page.screenshot({ path: info.outputPath('result-line.png') });
    });
  });
}

/** A tablet in landscape keeps the columns; a wide phone in landscape gets the drawers. */
const TOUCH_SIZES = [
  { name: 'tablet-landscape', width: 1280, height: 800 },
  { name: 'phone-landscape-wide', width: 915, height: 412 },
] as const;

for (const size of TOUCH_SIZES) {
  test.describe(`${size.name} ${size.width}×${size.height}, by touch`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, hasTouch: true });

    test('a lesson opens, no sideways scrolling, Tệp and Settings on screen', async ({ page }) => {
      await openLab(page);
      await page.getByRole('radio', { name: 'Vật lý' }).click();
      if (size.width < 1100) await libraryToggle(page).click();
      else await expect(libraryToggle(page)).toBeHidden();
      await library(page).getByRole('button', { name: 'Ném xiên', exact: true }).click();
      await expect(page.locator('.stage__hud-title')).toHaveText('Ném xiên', { timeout: 20_000 });
      expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
      for (const button of barEnds(page)) await expect(button).toBeInViewport({ ratio: 1 });
    });
  });
}

test.describe('748×360 by touch: the other screens', () => {
  test.use({ viewport: { width: 748, height: 360 }, hasTouch: true });

  test('every Settings page fits the screen', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await openLab(page);
    await barEnds(page)[1]!.click();
    const dialog = page.getByRole('dialog', { name: 'Cài đặt' });
    await expect(dialog).toBeVisible();
    const tabs = dialog.getByRole('tab');
    const count = await tabs.count();
    expect(count).toBeGreaterThan(10);
    for (let i = 0; i < count; i++) {
      const tab = tabs.nth(i);
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(dialog.getByRole('tabpanel')).toBeVisible();
      const box = await dialog.boundingBox();
      expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(748);
      expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
    }
    await dialog
      .locator('.dialog__header')
      .getByRole('button', { name: 'Đóng', exact: true })
      .click();
    await expect(dialog).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('Science Studio opens from the library drawer and fits', async ({ page }) => {
    await openLab(page);
    await libraryToggle(page).click();
    await openStudioFromLab(page);
    expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
    for (const button of barEnds(page)) await expect(button).toBeInViewport({ ratio: 1 });
  });

  test("AI Teacher's page fits, its send button on screen", async ({ page }) => {
    await page.goto('/');
    await page.locator('.launch-card--teacher').click();
    const screen = page.getByRole('region', { name: 'Dạy học bằng AI' });
    await expect(screen).toBeVisible();
    await expect(screen.getByRole('button', { name: 'Gửi câu hỏi' })).toBeInViewport({ ratio: 1 });
    expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
  });

  test('the periodic table shows its 18 columns', async ({ page }) => {
    await openLab(page);
    await page.getByRole('radio', { name: 'Hóa học' }).click();
    await libraryToggle(page).click();
    await library(page).getByRole('button', { name: 'Bảng tuần hoàn', exact: true }).click();
    const table = page.getByRole('grid', { name: 'Bảng tuần hoàn' });
    await expect(table).toBeVisible({ timeout: 20_000 });
    // Group 1 and group 18 of period 1: the table's two ends.
    for (const name of ['1 H Hydrogen', '2 He Helium']) {
      await expect(table.getByRole('gridcell', { name })).toBeInViewport({ ratio: 1 });
    }
    expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
  });
});

/** Android tablets ignore the landscape lock from Android 16: the copy then asks to turn it. */
test.describe('the rotate notice', () => {
  const notice = (page: Page) => page.getByRole('alert').filter({ hasText: 'Xoay ngang máy' });
  const android = (page: Page) =>
    page.evaluate(() => {
      document.documentElement.dataset.platform = 'android';
    });

  test('shows on the Android copy held upright (390×844), never on a computer', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('.launch-card--lab')).toBeVisible();
    await expect(notice(page)).toBeHidden();
    await android(page);
    await expect(notice(page)).toBeVisible();
  });

  test('stays above an open modal dialog (Settings) on the Android copy held upright', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openLab(page);
    await barEnds(page)[1]?.click();
    await expect(page.getByRole('dialog', { name: 'Cài đặt' })).toBeVisible();
    await android(page);
    await expect(notice(page)).toBeVisible();
    // Visible is not enough (a dialog in the top layer would cover it), and the modal dialog makes
    // the notice inert, so no hit test finds it: the screen must look the same without the dialog.
    const withDialog = await page.screenshot();
    // Nor does a tap go through it to the dialog below.
    expect(
      await page.evaluate(() => document.elementFromPoint(195, 420)?.closest('dialog') ?? null),
    ).toBeNull();
    await page.evaluate(() => document.querySelector<HTMLDialogElement>('dialog[open]')?.close());
    await expect(page.getByRole('dialog', { name: 'Cài đặt' })).toBeHidden();
    expect((await page.screenshot()).equals(withDialog)).toBe(true);
  });

  test('stays hidden on the Android copy in landscape (844×390)', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/');
    await expect(page.locator('.launch-card--lab')).toBeVisible();
    await android(page);
    await expect(notice(page)).toBeHidden();
  });
});

test('1366×768 keeps the columns: no drawer buttons', async ({ page }) => {
  await openLab(page);
  await expect(library(page)).toBeVisible();
  await expect(libraryToggle(page)).toBeHidden();
});
