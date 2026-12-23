import { expect, test } from '@playwright/test';
import { continueInto, sceneSave } from './saves';
import { before, centreOf, E_TEACHER, K_TEACHER, WING_SCENE } from './station';
import { Aim, expectDebug, lookAngles, shot, use, type Vec3 } from './support';

// Phase N2 (room, docs/phase-n2-design.md §2.2), in the real app: a wall screen of the Physics wing
// (Phase N11: one in each topic room's teacher area). E on it opens its panel (the mouse freed):
// the experiments of its own room by topic (a planned topic would be listed Coming soon, locked); one
// chosen shows its equipment (the shelf beside its bench) and steps, and the screen in the world
// mirrors it (debug panel's Screen line); "Guide me" follows its guided task (Task line, the task
// panel) and returns to the game; reopened, "Stop the guide". Electricity's screen lists its own
// room's experiments, not Kinematics'. Then the same panel at a phone's 844 × 390 in Vietnamese: one
// column, buttons a finger can hit.

/** Before a room's screen, 1.5 m out from its face, and its face. */
function screenOf(id: string): { stand: Vec3; face: Vec3 } {
  const at = before(id, 1.5);
  return { stand: [at.x, 0, at.z], face: centreOf(id) };
}
const K = screenOf(K_TEACHER.screen);
const E = screenOf(E_TEACHER.screen);

test('wall screen: its room’s experiments by topic, one chosen, guided, the guide stopped', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = await continueInto(page, sceneSave(WING_SCENE, K.stand, K.face));
  const aim = new Aim(page);
  [aim.yaw, aim.pitch] = lookAngles(K.stand, K.face);
  await expectDebug(page, 'Screen', '—');

  await use(page, aim, K.face, K_TEACHER.screen, 'Use the experiment screen');
  const panel = page.locator('.wall-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.wall-topic h3').first()).toBeVisible();
  await expect(panel.locator('.wall-empty')).toContainText('Choose an experiment');

  // Free fall, by hand: its pieces and the shelf they are kept on beside its tower, its steps.
  await panel
    .getByRole('button', { name: /^Free fall/ })
    .first()
    .click();
  await expectDebug(page, 'Screen', 'free-fall');
  await expect(panel.locator('.wall-name')).toHaveText('Free fall');
  await expect(panel.locator('.wall-where')).toContainText('By hand');
  await expect(panel.locator('.wall-equipment tr')).not.toHaveCount(0);
  await expect(panel.locator('.wall-equipment')).toContainText('FF3'); // the electromagnet, the ball
  await expect(panel.locator('.wall-equipment')).toContainText('FF1'); // the timer
  await expect(panel.locator('.wall-steps li')).not.toHaveCount(0);
  await shot(page, 'wall-screen-1-chosen');

  // Guide me: the panel closes, the guide is followed.
  await panel.getByRole('button', { name: 'Guide me' }).click();
  await expect(panel).toBeHidden();
  await expectDebug(page, 'Task', 'guide\\.free-fall step 1/\\d+ ');
  await expect(page.locator('.task-panel .task-current')).toContainText('Guide: Free fall');
  await shot(page, 'wall-screen-2-guided');

  // Reopened: the guide is on; stopped.
  await use(page, aim, K.face, K_TEACHER.screen, 'Use the experiment screen');
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Stop the guide' }).click();
  await expectDebug(page, 'Task', '—');

  // The air track, by hand too: its pieces' shelves.
  await panel
    .getByRole('button', { name: /Air track: uniform motion/ })
    .first()
    .click();
  await expect(panel.locator('.wall-where')).toContainText('By hand');
  await expect(panel.locator('.wall-equipment')).toContainText('NL2'); // the glider, the blower
  await expect(panel.locator('.wall-equipment')).toContainText('NL1'); // the gates, the timer
  // Every topic has its room since N11 phase 4 (2026-12-15): nothing is locked, and another room's
  // experiment (the pendulum, in Waves) is not on Kinematics' screen. The locked, Coming-soon entry
  // is held on a fixture (src/content/topicStatus.test.ts: a planned topic's screen entry).
  await expect(panel.locator('.wall-choice.planned')).toHaveCount(0);
  await expect(panel.locator('.wall-choice', { hasText: 'Simple pendulum' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  expect(errors).toEqual([]);
});

test('wall screen in Electricity: its own room’s experiments, not Kinematics’', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = await continueInto(page, sceneSave(WING_SCENE, E.stand, E.face));
  const aim = new Aim(page);
  [aim.yaw, aim.pitch] = lookAngles(E.stand, E.face);
  await use(page, aim, E.face, E_TEACHER.screen, 'Use the experiment screen');
  const panel = page.locator('.wall-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.wall-choice:not(.planned)', { hasText: 'Free fall' })).toHaveCount(
    0,
  );
  await panel
    .getByRole('button', { name: /Ohm's law: series and parallel/ })
    .first()
    .click();
  await expectDebug(page, 'Screen', 'ohms-law');
  await expect(panel.locator('.wall-where')).toContainText('By hand');
  await expect(panel.locator('.wall-equipment')).toContainText('OL3'); // the resistors
  await expect(panel.locator('.wall-equipment')).toContainText('OL1'); // the supply, the switch
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  expect(errors).toEqual([]);
});

test('wall screen at 844 × 390, in Vietnamese: one column, finger-sized buttons', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.addInitScript(() => localStorage.setItem('simlab.settings.language', 'vi'));
  const errors = await continueInto(page, sceneSave(WING_SCENE, K.stand, K.face));
  const aim = new Aim(page);
  [aim.yaw, aim.pitch] = lookAngles(K.stand, K.face);
  await use(page, aim, K.face, K_TEACHER.screen, 'Dùng màn hình thí nghiệm');
  const panel = page.locator('.wall-panel');
  await expect(panel.locator('.wall-panel-head h2')).toHaveText('Màn hình thí nghiệm');
  await panel
    .getByRole('button', { name: /^Rơi tự do/ })
    .first()
    .click();
  await expect(panel.locator('.wall-name')).toHaveText('Rơi tự do');
  // One column: the details below the list, the whole panel on the screen.
  const nav = await panel.locator('.wall-panel-nav').boundingBox();
  const detail = await panel.locator('.wall-panel-detail').boundingBox();
  expect(detail!.y).toBeGreaterThan(nav!.y + nav!.height - 1);
  const box = await panel.locator('.wall-panel-box').boundingBox();
  expect(box!.width).toBeLessThanOrEqual(844);
  for (const button of await panel.locator('.wall-choice, .wall-guide, .wall-panel-close').all()) {
    const size = await button.boundingBox();
    if (size) expect(size.height).toBeGreaterThanOrEqual(44);
  }
  await shot(page, 'wall-screen-3-phone-vi');
  await panel.locator('.wall-panel-close').click();
  await expect(panel).toBeHidden();
  expect(errors).toEqual([]);
});
