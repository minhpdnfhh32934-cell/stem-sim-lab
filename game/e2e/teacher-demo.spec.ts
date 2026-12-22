import { expect, type Page, test } from '@playwright/test';
import { continueInto, sceneSave } from './saves';
import { before, centreOf, HUB_DOOR, K_TEACHER, KINEMATICS, SPEED, WING_SCENE } from './station';
import { afterFrame, Aim, approach, expectDebug, position, use, type Vec3 } from './support';

// Teacher demo ("Thầy làm mẫu") in the real app: start directly in Kinematics (Phase N11), follow
// the measuring-speed guide on its wall screen so the task/guide panel (with its "Teacher demo"
// button) is shown, then start `measuring-speed` from the picker while Mr. Quang is still in the
// hub. Assert that he walks in continuously through the lab's entrance door and Kinematics' sliding
// door (no jump > 0.75 m between 4 Hz debug samples), speaks his greeting caption and step 1's
// caption (the rail is at work on its bench already: its angle block first), advances to at least
// step 3, redoes the previous step when asked with E, and ends cleanly when told "Thank you, I will
// do it myself".

const WALL_SCREEN: Vec3 = centreOf(K_TEACHER.screen);
const WALL_STAND: Vec3 = (() => {
  const at = before(K_TEACHER.screen, 1.5);
  return [at.x, 0, at.z];
})();
const LAB_DOOR_XZ: readonly [number, number] = [HUB_DOOR.at[0], HUB_DOOR.at[2]];
/** Before the rail's bench and its shelf MS, between them: where he works its first steps. */
const WAIT_AT = SPEED.floor(-0.9, 2.2);
const GREETING_LINE = 'I am here, watch carefully, please.';
/** Step 1's caption: the angle block, from the rail's own shelf (its teacher's tip). */
const FIRST_STEP_LINE = `Go to shelf ${SPEED.code}3 and choose an Angle block`;

interface TeacherSample {
  readonly mode: string;
  readonly sceneId: string;
  readonly x: number;
  readonly z: number;
}

/** Parses the teacher's live mode, scene and (x, z) from the debug panel's `Talk:` line. */
async function readTeacher(page: Page): Promise<TeacherSample | null> {
  const text = await page.locator('.debug-text').innerText();
  const m = /Talk:[^\n]*\bteacher (\S+) (\S+) (-?[\d.]+), (-?[\d.]+)\b/.exec(text);
  if (!m) return null;
  return { mode: m[1]!, sceneId: m[2]!, x: Number(m[3]), z: Number(m[4]) };
}

/** Walks within reach of Mr. Quang in the Physics Lab, aims at him, and opens dialogue with E. */
async function talkToTeacher(page: Page, aim: Aim): Promise<void> {
  const box = page.locator('.dialogue-box');
  const prompt = page.locator('.hud-prompt');
  // Until a time, not a count of tries (2026-12-12): while he walks between cabinet C and the ramp
  // (a redone step sends him back and forth across the hall) the player waits for him to stop
  // rather than chase the point he has just left, which ran out of tries half a hall behind him.
  const until = Date.now() + 150_000;
  let last: TeacherSample | null = null;
  while (Date.now() < until) {
    if (await box.isVisible()) return;
    const t = await readTeacher(page);
    if (!t || t.sceneId !== WING_SCENE) {
      await page.waitForTimeout(300);
      continue;
    }
    const p = await position(page);
    const dist = Math.hypot(t.x - p[0], t.z - p[2]);
    const walking = last === null || Math.hypot(t.x - last.x, t.z - last.z) > 0.05;
    last = t;
    if (dist > 2.7 && walking) {
      await page.waitForTimeout(500); // two of the panel's 4 Hz readings
      continue;
    }
    if (dist > 2.7) {
      // He works at a bench: stop at ~2 m (dialogue range is 3 m) on the player's side, with a
      // loose tolerance; an unreachable point is not fatal, the loop re-reads the distance.
      const k = Math.max(0, (dist - 2) / dist);
      try {
        await approach(page, aim, p[0] + (t.x - p[0]) * k, p[2] + (t.z - p[2]) * k, 1.0);
      } catch {
        await page.waitForTimeout(300);
      }
      continue;
    }
    await aim.at([t.x, 1.15, t.z], p);
    const promptText = await prompt.innerText();
    const debugText = await page.locator('.debug-text').innerText();
    if (/Mr\. Quang/.test(promptText) || /Focus:\s+simlab-hub\/teacher\b/.test(debugText)) {
      await page.keyboard.press('e');
      await afterFrame(page);
      if (await box.isVisible()) return;
    } else {
      await page.waitForTimeout(200);
    }
  }
  await expect(box).toBeVisible();
}

test('teacher demo: walks in continuously, greets, advances, redoes a step, and stops on request', async ({
  page,
}) => {
  test.setTimeout(600_000);
  const errors = await continueInto(page, sceneSave(WING_SCENE, WALL_STAND, WALL_SCREEN));
  await expectDebug(page, 'Room', `${KINEMATICS}\\s+grounded`);
  await expectDebug(page, 'Talk', '— · teacher day simlab-hub');

  const aim = new Aim(page);
  await aim.sync();

  // 1. Follow the measuring-speed guide on the wall screen so the task/guide panel is shown.
  await use(page, aim, WALL_SCREEN, K_TEACHER.screen, 'Use the experiment screen');
  const wallPanel = page.locator('.wall-panel');
  await expect(wallPanel).toBeVisible();
  await wallPanel
    .getByRole('button', { name: /Measuring speed with photogates/ })
    .first()
    .click();
  await wallPanel.getByRole('button', { name: 'Guide me' }).click();
  await expect(wallPanel).toBeHidden();
  const taskPanel = page.locator('.task-panel');
  await expect(taskPanel).toBeVisible();

  // 2. Open the task panel with T (frees the mouse without pausing), click "Teacher demo",
  //    choose `measuring-speed`, and start the demonstration while Mr. Quang is still in the hub.
  await afterFrame(page);
  await page.keyboard.press('t');
  await afterFrame(page);
  await expect(taskPanel.locator('.task-list')).toBeVisible();
  const demoButton = taskPanel.locator('.demo-button');
  await expect(demoButton).toBeVisible();
  await expect(demoButton).toHaveText('Teacher demo');
  await demoButton.click();
  await expect(taskPanel.locator('.demo-choices')).toBeVisible();
  await taskPanel.locator('.demo-select').selectOption('measuring-speed');
  await taskPanel.locator('.demo-go').click();
  await expect(taskPanel.locator('.demo-note')).toBeHidden();
  await expect(taskPanel.locator('.demo-choices')).toBeHidden();
  await page.keyboard.press('t'); // close the task list and recapture the mouse
  await afterFrame(page);
  await expect(taskPanel.locator('.task-list')).toBeHidden();

  const status = taskPanel.locator('.demo-status');
  const caption = taskPanel.locator('.demo-caption');
  await expectDebug(page, 'Talk', '— · teacher demo ');
  await expect(status).toBeVisible();
  await expect(status).toContainText(/The teacher is demonstrating: step 1\/\d+/);

  // 3. Wait for Mr. Quang to walk in through the entrance door, greet, speak step 1's caption, and
  //    advance past step 1 while sampling his Physics Lab (x, z) at 4 Hz (polled faster): he enters
  //    beside the door and walks continuously, never jumping > 0.75 m between consecutive samples.
  const samples: [number, number][] = [];
  let sawGreeting = false;
  let sawFirstStep = false;
  await expect
    .poll(
      async () => {
        const t = await readTeacher(page);
        if (t && t.sceneId === WING_SCENE) {
          const last = samples.at(-1);
          if (!last || last[0] !== t.x || last[1] !== t.z) samples.push([t.x, t.z]);
        }
        const cap = await caption.innerText();
        if (cap.includes(GREETING_LINE)) sawGreeting = true;
        if (cap.includes(FIRST_STEP_LINE)) sawFirstStep = true;
        return status.innerText();
      },
      { timeout: 180_000, intervals: [50] },
    )
    .toMatch(/The teacher is demonstrating: step [2-9]\d*\/\d+/);

  expect(sawGreeting).toBe(true);
  expect(sawFirstStep).toBe(true);
  expect(samples.length).toBeGreaterThanOrEqual(4);
  const first = samples[0]!;
  const last = samples.at(-1)!;
  expect(Math.hypot(first[0] - LAB_DOOR_XZ[0], first[1] - LAB_DOOR_XZ[1])).toBeLessThan(3.5);
  expect(Math.hypot(last[0] - first[0], last[1] - first[1])).toBeGreaterThan(1.5);
  for (let i = 1; i < samples.length; i++) {
    const [a, b] = [samples[i - 1]!, samples[i]!];
    // 0.75 m: a reading a frame late came to 0.51 m at his walking pace (2026-12-12); a jump through
    // the door would be metres.
    expect(Math.hypot(b[0] - a[0], b[1] - a[1]), `demo walk sample ${i}`).toBeLessThanOrEqual(0.75);
  }

  // 4. Move before the rail's bench and shelf (where its first steps bring Mr. Quang) and wait until
  //    status reaches at least step 3 and he walks up near us.
  await aim.sync();
  await approach(page, aim, WAIT_AT.x, WAIT_AT.z, 0.3);
  await expect(status).toContainText(/The teacher is demonstrating: step [3-9]\d*\/\d+/, {
    timeout: 180_000,
  });
  await expect
    .poll(
      async () => {
        const t = await readTeacher(page);
        if (!t || t.sceneId !== WING_SCENE) return Infinity;
        return Math.hypot(t.x - WAIT_AT.x, t.z - WAIT_AT.z);
      },
      { timeout: 120_000, intervals: [200] },
    )
    .toBeLessThan(2.5);

  // 5. Press E on Mr. Quang, ask to redo the previous step, see his reply and status go back one.
  const box = page.locator('.dialogue-box');
  await talkToTeacher(page, aim);
  const beforeUndoMatch = /step (\d+)\/\d+/.exec(await status.innerText());
  expect(beforeUndoMatch).not.toBeNull();
  const beforeUndo = Number(beforeUndoMatch![1]);
  expect(beforeUndo).toBeGreaterThanOrEqual(3);
  const targetStep = beforeUndo - 1;
  await expect(box.locator('.dialogue-text')).toContainText('Yes? What can I do for you?');
  const choices = page.locator('.dialogue-choice-label');
  await expect(choices.nth(0)).toHaveText('Please redo the previous step for me');
  await expect(choices.nth(3)).toHaveText('Thank you, I will do it myself');
  await page.keyboard.press('1');
  await expect(box.locator('.dialogue-text')).toContainText(
    `All right, I will redo step ${targetStep}.`,
    { timeout: 30_000 },
  );
  await page.keyboard.press('Escape');
  await expect(page.locator('.dialogue')).toBeHidden();
  await expect(status).toContainText(
    new RegExp(`The teacher is demonstrating: step ${targetStep}/\\d+`),
    { timeout: 60_000 },
  );

  // 6. Tell Mr. Quang "Thank you, I will do it myself": he answers, tidies up and ends the demo.
  await aim.sync();
  await talkToTeacher(page, aim);
  await expect(choices.nth(3)).toHaveText('Thank you, I will do it myself');
  await page.keyboard.press('4');
  await expect(box.locator('.dialogue-text')).toContainText(
    'All right, I will put everything back and leave the bench to you.',
    { timeout: 30_000 },
  );
  await page.keyboard.press('Escape');
  await expect(page.locator('.dialogue')).toBeHidden();
  await expect(status).toBeHidden({ timeout: 180_000 });
  await expect(caption).toBeHidden();
  await expectDebug(page, 'Talk', '— · teacher (return|day) ');
  expect(errors).toEqual([]);
});
