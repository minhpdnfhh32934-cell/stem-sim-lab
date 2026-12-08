import { expect, test, type Page } from '@playwright/test';
import { openLab } from './nav';

/**
 * Small screens (plan #364, user decision 30/11/2026): below 1100 px the stage takes the whole
 * width and the library and the Inspector open as drawers from the top bar. Phones in portrait
 * and landscape and a tablet must not scroll sideways, and a lesson must open and run.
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
    await library(page).getByRole('button', { name: 'Ném xiên', exact: true }).click();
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

test('1366×768 keeps the columns: no drawer buttons', async ({ page }) => {
  await openLab(page);
  await expect(library(page)).toBeVisible();
  await expect(libraryToggle(page)).toBeHidden();
});
