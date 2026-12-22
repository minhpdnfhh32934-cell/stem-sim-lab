import { expect, test } from '@playwright/test';
import { expectDebug, openSolo } from './support';

// The menu's Play (Phú 2026-11-12): one Play button; Single player keeps each game in this
// browser (New game makes another, Continue plays the last, each listed with Play and Delete,
// a Delete asked twice); going in plays the entering transition. And the opening ends by sliding
// its logo onto the menu's. SwiftShader: nothing here is timed.

test('single player: games kept, the last continued, one deleted after asking', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await openSolo(page);
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled();
  await expect(page.locator('.play-empty')).toHaveText('No saved game yet.');

  // Two new games, each saved on going in (the autosave of the first room).
  for (let i = 0; i < 2; i++) {
    if (i > 0) {
      await page.reload();
      await openSolo(page);
    }
    await page.getByRole('button', { name: 'New game', exact: true }).click();
    await expect(page.locator('.enter-transition')).toBeVisible();
    if (i === 0) {
      await page.waitForTimeout(700); // covered: the portal, the streaks, the words
      await page.screenshot({ path: 'test-results/play-menu-1-entering.png' });
    }
    await expectDebug(page, 'Phase', 'playing');
    await expect(page.locator('.enter-transition')).toHaveCount(0);
  }
  await page.reload();
  await openSolo(page);
  const rows = page.locator('.play-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Game 2'); // the last played first
  await expect(rows.nth(1)).toContainText('Game 1');
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeEnabled();
  await page.screenshot({ path: 'test-results/play-menu-2-solo.png' });

  // Delete Game 1: asked first; Cancel keeps it, Delete removes it (and its save) for good.
  await page.getByRole('button', { name: 'Delete Game 1' }).click();
  await expect(rows.nth(1)).toContainText('Delete “Game 1”? This cannot be undone.');
  await rows.nth(1).getByRole('button', { name: 'Cancel' }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole('button', { name: 'Delete Game 1' }).click();
  await rows.nth(1).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(rows).toHaveCount(1);
  await page.reload();
  await openSolo(page);
  await expect(rows).toHaveCount(1);
  await expect(rows.nth(0)).toContainText('Game 2');
  const keys = await page.evaluate(() =>
    Object.keys(localStorage).filter((k) => k.startsWith('simlab.save.')),
  );
  expect(keys.some((k) => k.startsWith('simlab.save.solo-1'))).toBe(false);

  // Play on Game 2 from its row.
  await page.getByRole('button', { name: 'Play Game 2' }).click();
  await expectDebug(page, 'Phase', 'playing');
  expect(errors).toEqual([]);
});

test('the opening slides its logo onto the menu’s, then the menu’s own is shown', async ({
  page,
}) => {
  test.setTimeout(90_000);
  // Every frame's state, kept when it changes: the opening (its classes) and the menu's own emblem
  // (its visibility, its box). The flight lasts 0.9 s and starts when the game is ready — at once,
  // if the opening has already run its 3.6 s by then (SwiftShader loads slower than that) — so a
  // poll from the test after the fact misses it; the page's own frames do not.
  await page.addInitScript(() => {
    const samples: { intro: string; menu: string; box: string }[] = [];
    let seen = false; // the opening has been there (the first frames may come before it)
    (window as unknown as { introSamples: typeof samples }).introSamples = samples;
    const tick = () => {
      const emblem = document.querySelector('.menu-brand .menu-emblem');
      const box = emblem?.getBoundingClientRect();
      const sample = {
        intro: document.querySelector('.app-intro')?.className ?? '',
        menu: emblem ? getComputedStyle(emblem).visibility : '',
        box: box ? [box.x, box.y, box.width, box.height].join(',') : '',
      };
      const last = samples.at(-1);
      if (!last || last.intro !== sample.intro || last.menu !== sample.menu) samples.push(sample);
      seen ||= sample.intro !== '';
      if (!seen || sample.intro !== '') requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  // The emblem's flight, over the game's own background: the one it is made for. The live
  // background (the default) hides the menu's emblem (display: none) — nothing to land on, so the
  // opening fades instead — and plays the rocket's opening.
  await page.addInitScript(() => localStorage.setItem('simlab.settings.menuBackground', 'default'));
  await page.goto('/?intro=emblem');
  await expect(page.locator('.app-intro')).toHaveCount(1);
  // A key skips it, while the game still loads: it then ends as soon as the game is ready, into
  // the flight (its own motions jumped to their end first).
  await page.keyboard.press('Space');
  await expect(page.locator('.app-intro')).toHaveCount(0, { timeout: 60_000 });
  const samples = await page.evaluate(
    () =>
      (window as unknown as { introSamples: { intro: string; menu: string; box: string }[] })
        .introSamples,
  );
  const report = samples.map((s) => `${s.intro || '(gone)'} · ${s.menu} · ${s.box}`).join('\n');
  const flying = samples.filter((s) => s.intro.split(' ').includes('leaving'));
  // Mid-flight: the menu's own logo hidden in every frame (one logo), the intro's on its way.
  expect(flying.length, report).toBeGreaterThan(0);
  expect(
    flying.every((s) => s.menu === 'hidden'),
    report,
  ).toBe(true);
  // Landed: the intro gone, the menu's own shown where the flight ended.
  const landed = samples.at(-1);
  expect(landed?.intro, report).toBe('');
  expect(landed?.menu, report).toBe('visible');
  expect(landed?.box, report).toBe(flying[0]?.box);
  await expect(page.locator('.menu-brand .menu-emblem')).toHaveCSS('visibility', 'visible');
  await page.screenshot({ path: 'test-results/play-menu-4-landed.png' });
});
