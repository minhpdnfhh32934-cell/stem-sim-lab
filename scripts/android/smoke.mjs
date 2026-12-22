// Smoke test of the Android debug APK on the emulator (plan #402, docs/ANDROID.md "Smoke test on
// the emulator"): installs the x86_64 debug APK, opens SimLab, answers the age gate "Tôi chưa đủ
// 18 tuổi" and keeps the screenshots and logcat in test-results/android-smoke/ (Vite does not
// watch it), then opens every lesson of the library, one screenshot and one stretch of log each,
// goes back to the launch page with Android's Back button and opens SimLab 3D once.
// Playwright's _android API drives the app's WebView: debug APKs only, a release WebView cannot be
// inspected. Nothing here measures speed: the emulator draws in software.
//
//   npm run android:smoke -- [<apk>] [--no-install] [--topics=<n>]
//
// --topics=<n> opens only the first n lessons of each subject (0: none), for a quick run.
//
// The emulator must already run (`emulator -avd <name> -gpu swiftshader_indirect`). Installing
// first uninstalls the app, so the emulator copy's progress and settings are erased.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _android as android } from '@playwright/test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = join(root, 'test-results', 'android-smoke');
const PKG = 'vn.stemsimlab.desktop';
const DEFAULT_APK = join(
  root,
  'src-tauri/gen/android/app/build/outputs/apk/x86_64/debug/app-x86_64-debug.apk',
);

const args = process.argv.slice(2);
const install = !args.includes('--no-install');
const apk = resolve(args.find((a) => !a.startsWith('--')) ?? DEFAULT_APK);
const topicsArg = args.find((a) => a.startsWith('--topics='))?.slice('--topics='.length);
// A mistyped count would open no lesson at all and still pass.
if (topicsArg !== undefined && !/^\d+$/.test(topicsArg)) {
  console.error(`--topics=<n> needs a whole number (0 or more), not "${topicsArg}".`);
  process.exit(1);
}
const topicLimit = topicsArg === undefined ? Infinity : Number(topicsArg);
const SUBJECTS = ['Vật lý', 'Hóa học', 'Sinh học'];

/** What went wrong; the script exits with 1 when it is not empty. */
const problems = [];
let shots = 0;

const slug = (text) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 60);

/**
 * A screenshot of the whole device screen and the log since the last one, under one name. Only
 * main and system: logcat's default set also holds the crash buffer, which must stay whole for
 * crash.log at the end.
 */
async function record(device, name) {
  shots += 1;
  const base = join(out, `${String(shots).padStart(3, '0')}-${slug(name)}`);
  await device.screenshot({ path: `${base}.png` });
  writeFileSync(`${base}.log`, String(await device.shell('logcat -b main -b system -d -v time')));
  await device.shell('logcat -b main -b system -c');
  console.log(`  ${name}`);
}

/** 'ready', or what the stage shows instead (the same reading as tests/e2e/phone.ts). */
const stageState = (page) =>
  page.evaluate(() => {
    const stage = document.querySelector('.stage');
    if (!stage) return 'no stage';
    const problem = stage.querySelector(':scope > .stage__message, :scope > .stage__empty');
    if (problem) return `problem: ${problem.textContent.trim()}`;
    if (stage.querySelector(':scope > .stage__skeleton')) return 'loading';
    if (stage.classList.contains('stage--module')) return stage.children.length ? 'ready' : 'empty';
    return stage.querySelector('.stage__hud-title') ? 'ready' : 'loading';
  });

/** Waits until the stage shows the lesson; the last state when it does not within `timeout`. */
async function stageReady(page, timeout) {
  const end = Date.now() + timeout;
  let state = await stageState(page);
  while (state !== 'ready' && !state.startsWith('problem') && Date.now() < end) {
    await page.waitForTimeout(500);
    state = await stageState(page);
  }
  return state;
}

/** Every lesson of the library, subject by subject, from the drawer as a learner opens it. */
async function everyTopic(device, page) {
  const toggle = page.getByRole('button', { name: 'Thư viện chủ đề' });
  const library = page.getByRole('complementary', { name: 'Thư viện chủ đề' });
  for (const subject of SUBJECTS) {
    await page.getByRole('radio', { name: subject }).click();
    await toggle.click();
    const names = (await library.locator('.tree__topic-title').allInnerTexts()).slice(
      0,
      topicLimit,
    );
    await toggle.click();
    console.log(`${subject}: ${String(names.length)} lessons`);
    for (const name of names) {
      await toggle.click();
      const exact = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
      const title = page.locator('.tree__topic-title', { hasText: exact });
      await library.locator('.tree__topic--button').filter({ has: title }).click();
      // The emulator compiles and draws in software: a lesson may take a while.
      const state = await stageReady(page, 60_000);
      if (state !== 'ready') problems.push(`${subject} › ${name}: ${state}`);
      await page.waitForTimeout(500);
      await record(device, `${subject} ${name}`);
    }
  }
}

// Through adb: `device.input` needs Playwright's driver APK on the device, this does not.
const back = (device) => device.shell('input keyevent KEYCODE_BACK');

const running = async (device) => String(await device.shell(`pidof ${PKG}`)).trim() !== '';

/** Android's Back, layer by layer, up to the launch page (Back there would close the app). */
async function backToLaunch(device, page) {
  const launch = page.locator('.launch-card--lab');
  for (let i = 0; i < 5 && !(await launch.isVisible()); i += 1) {
    await back(device);
    await page.waitForTimeout(1500);
    if (!(await running(device))) {
      problems.push('Back closed SimLab before the launch page');
      return;
    }
  }
  if (!(await launch.isVisible())) problems.push('Back did not reach the launch page');
  await record(device, 'back to the launch page');
}

/** SimLab 3D once, from the library drawer, then Back until it is closed. */
async function openGame(device, page) {
  await page.locator('.launch-card--lab').click();
  await page.getByRole('button', { name: 'Thư viện chủ đề' }).click();
  await page
    .getByRole('complementary', { name: 'Thư viện chủ đề' })
    .getByRole('button', { name: /^SimLab 3D/ })
    .click();
  const game = page.getByRole('dialog', { name: 'SimLab 3D' });
  await game.waitFor({ timeout: 30_000 });
  // The game loads its own files and draws its menu in software on the emulator.
  await page.waitForTimeout(20_000);
  await record(device, 'SimLab 3D');
  for (let i = 0; i < 6 && (await game.isVisible()); i += 1) {
    await back(device);
    await page.waitForTimeout(1500);
  }
  if (await game.isVisible()) problems.push('Back did not close SimLab 3D');
  await record(device, 'after SimLab 3D');
}

/** First run: the profile steps, the age gate ("under 18": AI off), the AI step, the tour. */
async function firstRun(page) {
  const answers = ['Tôi chưa đủ 18 tuổi', 'Bỏ qua', 'Để sau', 'Xong'];
  for (let i = 0; i < 12; i += 1) {
    let answered = false;
    for (const name of answers) {
      const button = page.getByRole('button', { name, exact: true }).first();
      if (await button.isVisible()) {
        await button.click();
        answered = true;
        break;
      }
    }
    if (!answered) return;
    await page.waitForTimeout(500);
  }
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const devices = await android.devices().catch(() => []);
// An emulator only: installing uninstalls the app first, and a plugged-in phone would lose its data.
const device = devices.find((d) => d.serial().startsWith('emulator-'));
if (!device) {
  console.error('No Android emulator: start it first (docs/ANDROID.md).');
  process.exit(1);
}
console.log(`Device ${device.model()} (${device.serial()}), output in ${out}`);

try {
  if (install) {
    console.log(`Installing ${apk}`);
    await device.shell(`pm uninstall ${PKG}`);
    await device.installApk(apk, { timeout: 300_000 });
  }
  await device.shell(`am force-stop ${PKG}`);
  await device.shell('logcat -b all -c');
  await device.shell(`am start -W -n ${PKG}/.MainActivity`);
  const webView = await device.webView({ pkg: PKG }, { timeout: 120_000 });
  const page = await webView.page();
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  // A first start benchmarks the device and may wait for the WebView: give it time.
  await page.locator('.launch-card--lab, dialog[open]').first().waitFor({ timeout: 120_000 });
  await record(device, 'start');
  await firstRun(page);
  await page.locator('.launch-card--lab').waitFor({ timeout: 30_000 });
  await record(device, 'launch page');

  await page.locator('.launch-card--lab').click();
  await firstRun(page);
  await everyTopic(device, page);
  await backToLaunch(device, page);
  if (await running(device)) await openGame(device, page);
} catch (e) {
  problems.push(String(e));
} finally {
  // The crash buffer was emptied before the start and never since: it holds the whole run.
  const crashes = String(await device.shell('logcat -b crash -d -v time'));
  writeFileSync(join(out, 'crash.log'), crashes);
  if (crashes.trim() !== '') problems.push('a crash was logged: see crash.log');
  if (!(await running(device))) problems.push('SimLab is not running at the end');
  await device.close();
}

if (problems.length > 0) {
  console.error(`\n${String(problems.length)} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('\nSmoke test passed.');
