import { expect, test } from '@playwright/test';
import { drag, TOWER_HAND, TOWER_ID, TOWER_MAGNET, TOWER_TIMER, towerStates } from './byHand';
import {
  Aim,
  approach,
  expectDebug,
  labSave,
  menuContinue,
  menuNewGame,
  shot,
  use,
  type Vec3,
  openSettings,
} from './support';
import { TOWER } from './station';

// Phase 6G in the real app: the free-fall station played in Vietnamese. The language is chosen
// the way a player chooses it — Settings in the main menu — then Continue (Tiếp tục) into the
// Physics Lab; the run is the same as in free-fall.spec.ts and its numbers must be too: only the
// words change. The debug panel stays English, so it still reports the station's state. Since
// Phase N3 the tower is worked by hand (its desk, dials and monitor gone): the save is of the
// tower assembled by hand (the entity states an assembly keeps: the electromagnet on its rail at
// h 1.5 m holding the ball, the light gate plumb on the foot, the timer at d 0.01 s, the motion
// sensor under the head for the graphs; Earth), the player before it. The board read (Xem), the
// electromagnet dragged up the column to h 2.5 m (Kéo, left button), switched off (Ngắt điện nam
// châm điện: RUN), the results read on the timer (Xem kết quả). No desk, so this spec outlives
// the desks (N4–N6). Since Phase N11 the tower stands on its floor bay in Kinematics
// (e2e/station.ts). The cleanroom test below is unchanged.

const LAB = 'physics-lab';
const STAND: Vec3 = [TOWER_HAND.stand.x, 0, TOWER_HAND.stand.z];
const AT_BOARD = TOWER.boardStand;

// Theory written out here, independently of the game: a release from rest at h = 2.5 m on Earth.
const T_FALL = Math.sqrt((2 * 2.5) / 9.81);
const V_IMPACT = -Math.sqrt(2 * 9.81 * 2.5);
const hud = (value: number) => Number(value.toPrecision(4)).toString().replace('-', '−');
const panelValue = (value: number) => value.toFixed(3).replace('-', '−');

test('free fall in Vietnamese: chosen in Settings, played through, the same numbers', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(
    ({ key, value }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    },
    {
      key: 'simlab.save.slot-1',
      value: JSON.stringify(labSave(STAND, TOWER_HAND.column, towerStates({ sensor: true }))),
    },
  );
  await page.goto('/');
  await openSettings(page);
  await page.getByLabel('Tiếng Việt').check();
  await menuContinue(page);
  await expectDebug(page, 'Scene', LAB);
  await expectDebug(page, 'Phase', 'playing');

  const aim = new Aim(page);
  await aim.sync();
  // Assembled from the save: configured at once. The assembly's step is ticked from what is fitted
  // (StationSystem derives the setup steps on load); reading the board is not in a save, so the
  // objective's first step is still the board.
  await expectDebug(
    page,
    'Station',
    `${TOWER_ID} configured height=1.5 gravity=9.81 resolution=0.01 step 0/6`,
  );
  const objective = page.locator('.hud-objective');
  await expect(objective).toContainText('Rơi tự do');
  await expect(objective).toContainText('Bước 1/6');
  await expect(objective).toContainText('Nhìn vào bảng “Rơi tự do” trên tường và đọc.');
  await expect(page.locator('.hud-hint')).toContainText('Nhấp chuột để nhìn quanh');

  // The board: Xem (Inspect), its Vietnamese title in the notice. The objective moves past the
  // assembly (done: the tower stands assembled) to the next step not done, h, in Vietnamese.
  await approach(page, aim, AT_BOARD.x, AT_BOARD.z);
  await use(page, aim, TOWER_HAND.instructions, TOWER.boardId, 'Xem');
  await expect(page.locator('.hud-toast').last()).toContainText('Rơi tự do — hướng dẫn');
  await expectDebug(page, 'Station', `${TOWER_ID} configured .* step 2/6`);
  await expect(objective).toContainText('Bước 3/6');
  await expect(objective).toContainText('Kéo nam châm điện dọc thước tới độ cao h, ví dụ 1,5 m.');

  // h by hand (the desk's h dial, with its Tăng h / Giảm h, is gone): the electromagnet offers Kéo
  // (Drag, its Vietnamese name), dragged up the column from 1.5 to 2.5 m with the left button held.
  await approach(page, aim, TOWER_HAND.stand.x, TOWER_HAND.stand.z);
  await aim.at(TOWER_HAND.magnet(1.5));
  await expectDebug(page, 'Focus', TOWER_MAGNET);
  await expect(page.locator('.hud-prompt')).toContainText('Kéo Nam châm điện');
  await drag(page, aim, STAND, TOWER_HAND.magnet(1.5), TOWER_HAND.magnet(2.5), 'Kéo Nam châm điện');
  await expectDebug(
    page,
    'Station',
    `${TOWER_ID} configured height=2.5 gravity=9.81 resolution=0.01 step 3/6`,
  );

  // Ngắt điện nam châm điện (RUN, the desk's CHẠY): the same fall, the same results as in English.
  await use(page, aim, TOWER_HAND.magnet(2.5), TOWER_MAGNET, 'Ngắt điện nam châm điện');
  await expectDebug(
    page,
    'Station',
    `${TOWER_ID} completed .* fall-time=${T_FALL.toFixed(3)} impact-velocity=${V_IMPACT.toFixed(3)}`,
  );
  await expect(page.locator('.hud-toast').last()).toHaveText(
    `Rơi tự do — t: ${hud(T_FALL)} s · v: ${hud(V_IMPACT)} m/s`,
  );
  await aim.at(TOWER_HAND.column);
  await page.waitForTimeout(400);
  await shot(page, 'vietnamese-1-tower');

  // The results on the timer (the desk's wall monitor is gone): Xem kết quả, then the full results,
  // in Vietnamese around the same numbers.
  await aim.at(TOWER_HAND.timer);
  await expectDebug(page, 'Focus', TOWER_TIMER);
  await expect(page.locator('.hud-prompt')).toContainText('Xem kết quả');
  await page.waitForTimeout(400);
  await shot(page, 'vietnamese-2-timer');
  await page.keyboard.press('e');
  const panel = page.locator('.results-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('h2')).toContainText('Rơi tự do — lần chạy 1 (hoàn tất)');
  await expect(panel.locator('.results-table:not(.results-reading) th')).toHaveText([
    '',
    'Lý thuyết',
    'Mô phỏng',
    'Chênh lệch',
    'Thời gian rơi',
    'Vận tốc chạm sàn',
  ]);
  for (const [result, value, unit] of [
    ['fall-time', T_FALL, 's'],
    ['impact-velocity', V_IMPACT, 'm/s'],
  ] as const) {
    const row = panel.locator(`tr[data-result="${result}"]`);
    await expect(row.locator('.theory')).toHaveText(`${panelValue(value)} ${unit}`);
    await expect(row.locator('.measured')).toHaveText(`${panelValue(value)} ${unit}`);
  }
  await expect(panel.locator('.results-main h3')).toHaveText(
    'Thời gian rơi t, đọc bằng: Đồng hồ (cổng quang)',
  );
  await expect(panel.locator('table.results-reading th')).toHaveText([
    'Số đọc',
    'Độ phân giải d',
    'Độ không đảm bảo chuẩn u = d/√12',
    'Sai số làm tròn lớn nhất d/2',
  ]);
  await expect(panel.locator('table.results-reading[data-reading="fall-time"] td')).toHaveText([
    `${T_FALL.toFixed(2)} s`,
    '0.01 s',
    '0.0029 s',
    '0.005 s',
  ]);
  await expect(panel).toContainText('Khối lượng không ảnh hưởng');
  // The graphs need the motion sensor by hand (Q1): it is in the save, as the desk's run had them.
  await expect(panel.locator('svg[data-graph="height-time"]')).toContainText(
    'Độ cao theo thời gian',
  );
  await expect(panel.locator('svg[data-graph="height-time"]')).toContainText('y (m)');
  await expect(panel.locator('.results-runs h3')).toHaveText('Các lần chạy');
  await shot(page, 'vietnamese-3-results');
  expect(errors).toEqual([]);
});

test('the cleanroom entry in Vietnamese: objective, prompt and the reason the door stays shut', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await openSettings(page);
  await page.getByLabel('Tiếng Việt').check();
  await menuNewGame(page);
  await expectDebug(page, 'Scene', 'preparation-room');
  const objective = page.locator('.hud-objective');
  await expect(objective).toContainText('Vào phòng sạch');
  await expect(objective).toContainText('Bước 1/15 · Tìm hiểu quy định');
  await expect(objective).toContainText('Đọc quy định vào phòng sạch trên bảng thông báo.');
  // Spawn faces north through the doorway: walk down the corridor until the door is in focus.
  await page.keyboard.down('w');
  await expectDebug(page, 'Focus', 'cleanroom-corridor/door-hub');
  await page.keyboard.up('w');
  const reason = 'Chưa được vào. Tiếp theo: Đọc quy định vào phòng sạch trên bảng thông báo.';
  await expect(page.locator('.hud-prompt')).toContainText('Vào khu vực sạch (Sảnh SIMLAB)');
  await expect(page.locator('.hud-prompt .hud-blocked')).toHaveText(reason);
  await page.keyboard.press('e');
  await expect(page.locator('.hud-toast.warn').last()).toHaveText(reason);
  await page.screenshot({ path: 'test-results/vietnamese-4-entry-blocked.png' });
  await expectDebug(page, 'Scene', 'preparation-room'); // still here
  expect(errors).toEqual([]);
});
