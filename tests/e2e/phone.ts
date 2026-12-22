import { writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { CATALOG } from '../../src/app/catalog';
import vi from '../../src/app/i18n/locales/vi';
import type { Subject } from '../../src/app/workspaceStore';
import { openLab } from './nav';

/**
 * Every lesson at a phone's size (plan #402 group 1): 748×360 by touch, the Low quality tier (a
 * phone's usual benchmark result). One test per catalog topic, so a new topic is checked without
 * editing a list. Hard checks: no page error, no sideways scrolling, Tệp and Settings on screen,
 * the stage shows the lesson. Text under 12 px and targets under 40 px are only reported
 * (`soft-report.json` in the test's output folder), never a failure.
 */
const SUBJECT_NAME: Record<Subject, string> = {
  physics: 'Vật lý',
  chemistry: 'Hóa học',
  biology: 'Sinh học',
};

const TOPIC_NAMES: Record<string, string> = vi.topics;

function topicsOf(subject: Subject): { id: string; name: string }[] {
  return CATALOG[subject].flatMap((chapter) =>
    chapter.topics.map(({ id }) => ({ id, name: TOPIC_NAMES[id] ?? id })),
  );
}

/** 'ready', 'none' (no stage yet), 'loading', or the error / empty text the stage shows. */
async function stageState(page: Page): Promise<string> {
  return page.evaluate(() => {
    const stage = document.querySelector('.stage');
    if (!stage) return 'none';
    const problem = stage.querySelector(':scope > .stage__message, :scope > .stage__empty');
    if (problem) return `problem: ${problem.textContent.trim()}`;
    if (stage.querySelector(':scope > .stage__skeleton')) return 'loading';
    if (stage.classList.contains('stage--module'))
      return stage.children.length > 0 ? 'ready' : 'loading';
    return stage.querySelector('.stage__hud-title') ? 'ready' : 'loading';
  });
}

/** Visible text under 12 px and visible targets under 40 px (soft report, plan #402). */
async function softReport(page: Page) {
  return page.evaluate(() => {
    const onScreen = (el: Element) => {
      const r = el.getBoundingClientRect();
      return (
        r.width > 0 &&
        r.height > 0 &&
        r.right > 0 &&
        r.bottom > 0 &&
        r.left < innerWidth &&
        r.top < innerHeight &&
        el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
      );
    };
    const label = (el: Element) =>
      (el.getAttribute('aria-label') ?? el.textContent).trim().replace(/\s+/g, ' ').slice(0, 60);
    const smallText = new Set<string>();
    for (const el of document.querySelectorAll('body *')) {
      const ownText = [...el.childNodes].some(
        (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '',
      );
      if (!ownText || !onScreen(el)) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      // 0.75rem comes out as 11.998px: half a hundredth is rounding, not a smaller size.
      if (size < 11.95)
        smallText.add(`${size.toFixed(1)}px ${el.tagName.toLowerCase()} "${label(el)}"`);
    }
    const smallTargets = new Set<string>();
    const targets =
      'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=radio], [role=checkbox], [role=menuitem], [role=slider]';
    for (const el of document.querySelectorAll(targets)) {
      if (!onScreen(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 39.5 || r.height < 39.5) {
        smallTargets.add(
          `${Math.round(r.width)}×${Math.round(r.height)} ${el.tagName.toLowerCase()} "${label(el)}"`,
        );
      }
    }
    return { smallText: [...smallText], smallTargets: [...smallTargets] };
  });
}

/** One test per topic of `subject`, opened from the library drawer as a learner does. */
export function phoneTopicTests(subject: Subject): void {
  test.describe(SUBJECT_NAME[subject], () => {
    // Each test opens its own page: they can share the workers (one worker per file otherwise).
    test.describe.configure({ mode: 'parallel' });
    test.use({ viewport: { width: 748, height: 360 }, hasTouch: true });

    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem(
          'stemsim.perf',
          JSON.stringify({ state: { preference: 'low', benchmark: null }, version: 1 }),
        );
      });
    });

    for (const { id, name } of topicsOf(subject)) {
      test(`${name} (${id}): opens at 748×360 by touch, fits, keeps Tệp and Settings`, async ({
        page,
      }, info) => {
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        await openLab(page);
        await page.getByRole('radio', { name: SUBJECT_NAME[subject] }).click();
        await page.getByRole('button', { name: 'Thư viện chủ đề' }).click();
        await page
          .getByRole('complementary', { name: 'Thư viện chủ đề' })
          .getByRole('button', { name, exact: true })
          .click();
        // A lazy module's first open waits for the dev server to compile it (up to ~20 s).
        await expect.poll(() => stageState(page), { timeout: 20_000 }).toBe('ready');
        await page.waitForTimeout(300);

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
        // `.shell` clips what is too wide, so the page cannot tell: look at the bar's ends.
        await expect(page.locator('.topbar').getByRole('button', { name: /^Tệp/ })).toBeInViewport({
          ratio: 1,
        });
        await expect(
          page.locator('.topbar').getByRole('button', { name: 'Cài đặt', exact: true }),
        ).toBeInViewport({ ratio: 1 });

        const report = await softReport(page);
        const file = info.outputPath('soft-report.json');
        await writeFile(file, JSON.stringify({ id, name, ...report }, null, 2));
        await info.attach('soft-report', { path: file, contentType: 'application/json' });
        info.annotations.push({
          type: 'soft',
          description: `${report.smallText.length} texts < 12 px, ${report.smallTargets.length} targets < 40 px`,
        });
        expect(errors).toEqual([]);
      });
    }
  });
}
