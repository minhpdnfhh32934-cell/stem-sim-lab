import { expect, type Page, test } from '@playwright/test';
import {
  Aim,
  afterFrame,
  approach,
  continueFrom,
  EYE_HEIGHT,
  expectDebug,
  labSave,
  menuContinue,
  position,
  shot,
  type Vec3,
} from './support';
import { beforeSlot, focusOf, launcherStates, slotOf } from './byHand';
import { LAUNCHER } from './station';

// Phase N2, the lab tablet in the real app; since Phase N11 three tablets on Kinematics' wall dock
// TK (open, no doors), by its teacher's area. A tablet taken from the dock with E and carried beside
// the projectile launcher; held, E opens the panel (not a set-down): Connect lists the
// launcher (within 3 m, it has readings), a tap connects it; Graph shows the live graph and the
// results, Runs the run history, Guide its steps, Simulation the gravity presets — Earth first,
// the others marked simulated — and a choice goes through the station (the launcher's g becomes
// the Moon's). Esc closes it; F sets the tablet down. Then the same by touch at 844 × 390, the
// tablet taken out of the bag beside the launcher. Software WebGL; nothing here is a GPU number.

const TABLET = LAUNCHER.piece('tablet-1');
const STATION = LAUNCHER.id;
/** The dock's slot of the tablets, and before it, level with it (the stock's own layout). */
const dock = slotOf(TABLET);
const AT_DOCK = beforeSlot(dock);
/** The dock's id as the Focus line's pattern (`expectDebug` takes a regular expression). */
const dockFocus = focusOf(dock);
/** Beside the projectile lane, the launcher within the tablet's 3 m. */
const BY_LAUNCHER: Vec3 = LAUNCHER.at(1.5, 0, -1.8);
/**
 * The floor 1.2 m east of where the player stands, where G sets the tablet down. Not a fixed point:
 * `approach` stops within 0.3 m of BY_LAUNCHER, and from x = 1.51 the old fixed point (x = 3) was
 * 2.21 m from the eye, past the 2.2 m reach (refused as too far, the tablet kept in hand).
 */
const floorAhead = (at: Vec3): Vec3 => [at[0] + 1.2, 0, at[2]];

// The launcher on its pad, its tape and camera fitted: by hand (Phase N3) it has readings only from
// the instruments on it.
const LAUNCHER_READY = launcherStates({ camera: true, loaded: null });
const SAVE = labSave([AT_DOCK.x, 0, AT_DOCK.z], dock.center, LAUNCHER_READY);
/** Beside the launcher with tablet 1 in the bag (taken from its dock earlier). */
const BAGGED = (() => {
  const save = labSave(BY_LAUNCHER, LAUNCHER.at(0, 0.3, 0), {
    ...LAUNCHER_READY,
    [TABLET]: { 'stock.out': true },
  });
  const stacks = [{ slot: 0, item: 'lab-tablet', placements: [TABLET] }];
  return {
    ...save,
    player: { ...save.player, inventory: { stacks, selected: 0 } },
  };
})();

const panel = (page: Page) => page.locator('.lab-tablet');
const tab = (page: Page, name: RegExp) => panel(page).getByRole('tab', { name });

test.describe('the lab tablet', () => {
  test('taken from its dock, opened, connected to the launcher, every tab, a simulated g', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const errors = await continueFrom(page, SAVE);
    const aim = new Aim(page);
    await aim.sync();
    await aim.at(dock.center);
    await expectDebug(page, 'Focus', dockFocus);
    await expect(page.locator('.hud-prompt')).toContainText('Take one');
    await page.keyboard.press('e');
    await afterFrame(page);
    await expectDebug(page, 'Holding', TABLET);
    // Still aimed at its shelf, E puts it back (the aim takes the held piece, as for every piece
    // from a shelf); looking away, along the wall the way it is carried, E opens it, F sets it down.
    await expect(page.locator('.hud-prompt')).toContainText(
      `Put it back on shelf ${dock.shelf.id}`,
    );
    await aim.at([BY_LAUNCHER[0], EYE_HEIGHT, BY_LAUNCHER[2]]);
    await expectDebug(page, 'Focus', '—');
    await expect(page.locator('.hud-prompt')).toContainText('Open the tablet');
    await expect(page.locator('.hud-prompt')).toContainText('Set down');
    // Across the room to beside the projectile lane.
    await approach(page, aim, BY_LAUNCHER[0], BY_LAUNCHER[2]);
    await expectDebug(page, 'Holding', TABLET);

    // E opens the panel; the tablet stays in the hands.
    await page.keyboard.press('e');
    await expect(panel(page)).toBeVisible();
    await expectDebug(page, 'Holding', TABLET);
    await expect(tab(page, /^Connect$/)).toHaveAttribute('aria-selected', 'true');
    for (const name of [/^Graph$/, /^Runs$/, /^Guide$/, /^Simulation$/]) {
      await expect(tab(page, name)).toBeDisabled();
    }
    const station = panel(page).locator(`.lab-tablet-station[data-station="${STATION}"]`);
    await expect(station).toBeVisible();
    await shot(page, 'tablet-1-connect');

    // Connected: straight to its Graph tab, every tab open.
    await station.click();
    await expect(panel(page).locator('.lab-tablet-title')).toContainText('Projectile');
    await expect(tab(page, /^Graph$/)).toHaveAttribute('aria-selected', 'true');
    await expect(panel(page).locator('.ws-graph')).toBeVisible();
    await expect(panel(page).locator('.results-panel')).toBeVisible();
    await expect(panel(page).locator('.results-runs')).toBeHidden();
    await shot(page, 'tablet-2-graph');

    await tab(page, /^Runs$/).click();
    await expect(panel(page).locator('.results-runs')).toBeVisible();
    await tab(page, /^Guide$/).click();
    await expect(panel(page).locator('.lab-tablet-step').first()).toBeVisible();
    await shot(page, 'tablet-3-guide');

    // Simulation: Earth first and pressed, the others marked simulated; the Moon chosen.
    await tab(page, /^Simulation$/).click();
    await expect(panel(page).locator('.lab-tablet-sim-banner')).toContainText('Simulation');
    const choices = panel(page).locator('.lab-tablet-choice');
    await expect(choices.first()).toContainText('Earth');
    await expect(choices.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(choices.nth(1)).toContainText('Simulated');
    await panel(page).locator('.lab-tablet-choice[data-value="1.62"]').click();
    await expect(panel(page).locator('.lab-tablet-choice[data-value="1.62"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(panel(page).locator('.lab-tablet-chip')).toContainText('1.62');
    await shot(page, 'tablet-4-simulation');

    // Esc closes it; back in the game, G sets the tablet down on the floor.
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await aim.at(floorAhead(await position(page)));
    await page.keyboard.press('g');
    await afterFrame(page);
    await expectDebug(page, 'Holding', '—');
    expect(errors).toEqual([]);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 844, height: 390 } });

    test('every tab by touch at 844 × 390', async ({ page }) => {
      test.setTimeout(240_000);
      await page.addInitScript(
        ({ key, value }) => {
          if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
        },
        { key: 'simlab.save.slot-1', value: JSON.stringify(BAGGED) },
      );
      await page.goto('/?device=phone&debug=1');
      await menuContinue(page);
      await expectDebug(page, 'Phase', 'playing');
      // Out of the bag (the selected slot holds it): the bag's touch button puts it in the hands.
      await page.locator('.touch-button[data-action="stow"]').click();
      await expectDebug(page, 'Holding', TABLET);
      const use = page.locator('.touch-button[data-action="interact"]');
      await expect(page.locator('.touch-button[data-action="secondary"]')).toBeVisible();
      await use.click();
      await expect(panel(page)).toBeVisible();
      // Every tab and button a finger's size, nothing off the screen.
      await panel(page).locator(`.lab-tablet-station[data-station="${STATION}"]`).click();
      for (const name of [/^Connect$/, /^Graph$/, /^Runs$/, /^Guide$/, /^Simulation$/]) {
        const button = tab(page, name);
        await button.click();
        await expect(button).toHaveAttribute('aria-selected', 'true');
        const box = await button.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= 844).toBe(true);
        await shot(page, `tablet-phone-${name.source.replace(/\W/g, '')}`);
      }
      await panel(page).locator('.lab-tablet-choice[data-value="3.71"]').click();
      await expect(panel(page).locator('.lab-tablet-choice[data-value="3.71"]')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await panel(page).locator('.lab-tablet-close').click();
      await expect(panel(page)).toBeHidden();
    });
  });
});
