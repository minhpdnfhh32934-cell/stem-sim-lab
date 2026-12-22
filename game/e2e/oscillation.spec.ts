import { expect, type Page, test } from '@playwright/test';
import {
  AT_SPRING,
  drag,
  fit as fitPiece,
  RULE_READ,
  SPRING_STAND,
  springEnd,
  springStates,
  VIETNAMESE,
} from './byHand';
import { HOOKE } from './station';
import {
  Aim,
  approach,
  expectDebug,
  freeMouse,
  labSave,
  menuContinue,
  openResults,
  shot,
  SPRING_RUN_MS,
  use,
  type Vec3,
} from './support';

// Phase 14C in the real app, played in Vietnamese, by hand since Phase N3: the spring's swing
// measured and analysed. Continued from a save with the spring stand assembled (the 200 N/m spring,
// the ζ = 0.05 vane, the rule zeroed, the motion sensor under the hanger — a period needs its
// samples — and 0.5 kg hung); three runs, each the hanger drawn 0.02 m below rest and let go, with
// 0.5 kg, then 1 kg and 2 kg (a 500 g and a 1 kg slotted mass fetched from shelf HK3 in between): on
// the rule's results, the last run's period measured from its samples against the damped and
// undamped theory, its peaks and decay; then the runs' T² against m fitted, 4π²/a against
// k(1 − ζ²); then a 430 px window. Everything is read from the page. Since N11 phase 2a
// (2026-12-14) the spring stand is on its floor bay in the Dynamics room (byHand's spring helpers).

const STATION = HOOKE.id;
const piece = (name: string) => HOOKE.piece(`spring-${name}`);
const FROM_STAND: Vec3 = [AT_SPRING.x, 0, AT_SPRING.z];
const SAVE = labSave(
  [HOOKE.boardStand.x, 0, HOOKE.boardStand.z],
  HOOKE.board,
  springStates({
    spring: 'k200',
    masses: ['mass-50g', 'mass-200g', 'mass-100g-1', 'mass-100g-2'],
    vane: 'vane-005',
    sensor: true,
  }),
);
// The damped period of 2 kg on 200 N/m at ζ = 0.05, and 4π²/a in theory, k(1 − ζ²).
const TD = (2 * Math.PI * Math.sqrt(2 / 200)) / Math.sqrt(1 - 0.05 ** 2);
const K_DAMPED = 200 * (1 - 0.05 ** 2);
/** The rest extension m·g/k on the 200 N/m spring. */
const rest = (m: number) => (m * 9.81) / 200;

/**
 * The hanger's stem with `m` hung at rest: 30 mm below its top edge, where its box ends
 * (`letGoSpring`'s grab; aimed at the edge itself, the view met the stand behind, GPU 2026-12-04).
 */
const stem = (m: number): Vec3 => {
  const [x, y, z] = springEnd(rest(m));
  return [x, y - 0.03, z];
};

/** The hanger, at rest with `m` hung, drawn down 0.02 m and let go; the run to its end. */
async function runToEnd(page: Page, aim: Aim, m: number, settings: string) {
  await approach(page, aim, AT_SPRING.x, AT_SPRING.z);
  const grab = stem(m);
  await drag(page, aim, FROM_STAND, grab, [grab[0], grab[1] - 0.02, grab[2]], 'Kéo');
  await expect(page.locator('.debug-text')).toContainText(
    new RegExp(`Station:\\s+${STATION} completed ${settings} `),
    { timeout: SPRING_RUN_MS },
  );
}

/** E on the hanger after a run: steadied (RESET), it hangs at rest again. */
async function steady(page: Page, aim: Aim, m: number) {
  await use(page, aim, stem(m), piece('hanger'), 'Giữ yên');
  await expectDebug(page, 'Station', `${STATION} configured `);
}

test('the spring swing in Vietnamese: period, decay, and T² against m', async ({ page }) => {
  test.setTimeout(1_800_000);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(
    ({ save, value }) => {
      if (localStorage.getItem('simlab.save.slot-1') === null) {
        localStorage.setItem('simlab.save.slot-1', save);
      }
      localStorage.setItem('simlab.settings.language', value);
    },
    { save: JSON.stringify(SAVE), value: 'vi' },
  );
  await page.goto('/');
  await menuContinue(page);
  await expectDebug(page, 'Phase', 'playing');
  const aim = new Aim(page);
  await aim.sync();
  await approach(page, aim, AT_SPRING.x, AT_SPRING.z);
  await expectDebug(
    page,
    'Station',
    `${STATION} configured mass=0.5 stiffness=200 resolution=0.001 offset=0 damping=0.05 `,
  );

  // 1. 0.5 kg, then 1 kg (+ 500 g) and 2 kg (+ 1 kg), each let go 0.02 m below rest, to its end.
  await runToEnd(page, aim, 0.5, 'mass=0.5 stiffness=200 resolution=0.001 offset=0.02');
  await steady(page, aim, 0.5);
  await fitPiece(page, aim, SPRING_STAND, piece('mass-500g'), VIETNAMESE);
  await runToEnd(page, aim, 1, 'mass=1 stiffness=200');
  await steady(page, aim, 1);
  await fitPiece(page, aim, SPRING_STAND, piece('mass-1kg-1'), VIETNAMESE);
  await runToEnd(page, aim, 2, 'mass=2 stiffness=200');

  // 2. The last run's swing, measured from its samples: T against T_d and T₀, peaks, decay.
  const panel = await openResults(page, aim, RULE_READ, piece('rule'));
  await expect(panel.locator('h3').filter({ hasText: 'Dao động, đo từ các mẫu' })).toBeVisible();
  const swing = (name: string) =>
    panel.locator(`table.oscillation-table tr[data-oscillation="${name}"] td`);
  await expect(swing('period')).toHaveText(/^[\d.]+ s qua \d+ dao động trọn vẹn$/);
  const measured = parseFloat((await swing('period').textContent()) ?? '');
  const damped = parseFloat((await swing('period-damped').textContent()) ?? '');
  const undamped = parseFloat((await swing('period-undamped').textContent()) ?? '');
  expect(Math.abs(damped / TD - 1)).toBeLessThan(1e-4); // the theory shown is T_d …
  expect(Math.abs(measured / TD - 1)).toBeLessThan(5e-3); // … which the samples give,
  expect(undamped).toBeLessThan(damped); // … not T₀
  await expect(swing('zeta')).toContainText('(đặt là 0.05)');
  const peaks = panel.locator('svg[data-oscillation="peaks"]');
  expect(await peaks.locator('circle.dot').count()).toBeGreaterThanOrEqual(3);
  await expect(peaks.locator('polyline[data-line="fit"]')).toHaveCount(1);
  await expect(peaks.locator('polyline[data-line="theory"]')).toHaveCount(1);
  await expect(panel).toContainText('Lý thuyết qua các đỉnh: |y₀|·e^(−ζω₀t)');
  await shot(page, 'oscillation-1-swing');

  // 3. T² against m over the three runs: one spring, one ζ; 4π²/a against k(1 − ζ²).
  await freeMouse(page);
  await panel.getByRole('button', { name: 'Phân tích các lần chạy: bảng và đường khớp' }).click();
  await panel.locator('select.analysis-which').selectOption('period');
  await expect(panel.locator('select.analysis-group option')).toHaveText([
    'k 200 N/m · ζ 0.05 (3 lần chạy)',
  ]);
  const fit = (name: string) => panel.locator(`table.analysis-fit tr[data-fit="${name}"] td`);
  await expect(fit('n')).toHaveText('3 trên 3');
  const k = parseFloat((await fit('derived').textContent()) ?? '');
  expect(Math.abs(k / K_DAMPED - 1)).toBeLessThan(1e-2);
  await expect(fit('derived-theory')).toHaveText('199.5 N/m');
  await expect(panel.locator('svg[data-analysis="period"] circle.dot')).toHaveCount(3);
  await expect(panel).toContainText('k(1 − ζ²)');
  await shot(page, 'oscillation-2-period-fit');

  // 4. A narrow window: still no sideways scroll of the page.
  await page.setViewportSize({ width: 430, height: 820 });
  // The canvas follows on the window's resize event, a moment later under software WebGL.
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBeLessThanOrEqual(0);
  const box = await panel.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 430).toBe(true);
  await shot(page, 'oscillation-3-narrow');
  expect(errors).toEqual([]);
});
