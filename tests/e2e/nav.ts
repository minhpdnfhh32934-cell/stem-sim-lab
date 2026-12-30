import { expect, type Page } from '@playwright/test';

/**
 * The app starts on the launch page (two entries: "Virtual Lab" and "AI Teacher").
 * Lab tests enter the simulator the way a learner does: by clicking the lab card.
 */
export async function enterLab(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Virtual Lab/ }).click();
}

export async function openLab(page: Page): Promise<void> {
  await page.goto('/');
  await enterLab(page);
}

/**
 * Science Studio lives inside the lab (no launch card since 2026-10-20): its entry is the first
 * button of the lab's topic library.
 */
export async function openStudioFromLab(page: Page): Promise<void> {
  await page
    .getByRole('complementary', { name: 'Thư viện chủ đề' })
    .getByRole('button', { name: /^Science Studio/ })
    .click();
  await expectStudioShown(page);
}

/**
 * Science Studio is a lazy module: its first open in a page fetches about a hundred files from the
 * dev server, one import level after another (trace 03/12/2026: "Đang tải mô phỏng…" still on
 * screen 15 s after "Học theo bài", files still pending). Every way into the Studio, the inspector's
 * "Học theo bài" included, gives that first open the 20 s of any lazy module's first open.
 */
export async function expectStudioShown(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Science Studio' })).toBeVisible({
    timeout: 20_000,
  });
}

/** From the launch page: into the lab, then into Science Studio. */
export async function enterStudio(page: Page): Promise<void> {
  await enterLab(page);
  await openStudioFromLab(page);
}

/** From the launch page into one topic: lab → subject → topic. */
export async function openTopic(
  page: Page,
  subject: 'Vật lý' | 'Hóa học' | 'Sinh học',
  topic: string | RegExp,
): Promise<void> {
  await openLab(page);
  await page.getByRole('radio', { name: subject }).click();
  await page
    .getByRole('complementary', { name: 'Thư viện chủ đề' })
    .getByRole('button', { name: topic, exact: typeof topic === 'string' })
    .click();
}

/** The shared time bar of the open lesson (#495). A lesson plays when it opens: `reset` puts it at its start, still. */
export function timeBar(page: Page) {
  const bar = page.locator('.timeline');
  return {
    play: bar.getByRole('button', { name: 'Chạy (Space)' }),
    pause: bar.getByRole('button', { name: 'Tạm dừng (Space)' }),
    step: bar.getByRole('button', { name: 'Bước tiếp theo (.)' }),
    reset: bar.getByRole('button', { name: 'Đặt lại (R)' }),
    slider: bar.getByRole('slider'),
    speed: bar.getByRole('combobox'),
    text: bar.locator('output'),
  };
}

/** A lesson on the shared time bar plays once when it opens (#495): waits until it stands still. */
export async function openingRunOver(page: Page): Promise<void> {
  await expect(timeBar(page).play).toBeEnabled({ timeout: 40_000 });
}
