import { expect, type Page, test } from '@playwright/test';
import {
  AT_SPRING,
  drag,
  dragAlong,
  fit,
  putBack,
  RULE_AT,
  RULE_READ,
  SPRING_HOOK,
  SPRING_STAND as STAND,
  slotOf,
  squareHeld,
  take,
  toStation,
  closeTablet,
  openTablet,
  tabletPanel,
} from './byHand';
import { D_TABLET, DYNAMICS, HOOKE, roomMiddle } from './station';
import {
  afterFrame,
  Aim,
  approach,
  continueFrom,
  EYE_HEIGHT,
  expectDebug,
  labSave,
  menuContinue,
  openResults,
  SPRING_RUN_MS,
  use,
  type Vec3,
} from './support';

// Phase N3 in the real app: Hooke's law by hand at the spring stand, since N11 phase 2a (2026-12-14)
// on its floor bay in the Dynamics room with its parts on shelf HK beside it. The catalog lists it,
// not yet run; Continue from a save before its board, read it; then each piece from its shelf
// carried to the stand and fitted (E aimed at the stand: its step decides where it goes) — the
// hanger first, refused before a spring, put back on its shelf; the 20 N/m spring (HK2), the rule
// (HK1), the 50 g hanger and slotted masses (HK3) up to 0.5 kg, added up, a damping vane (HK2); the rule slid onto its zero
// (left button); the hanger drawn down 0.1 m and let go (RUN): it swings, then rests at
// Δl = m·g/k. E on the rule reads Δl and k. Reload and Continue: the assembly comes back fitted.
// No developer scene jump. The shelves' points are the stock's own layout (stock.ts), the stand's
// points its item's (spring-stand: the hook, the rule's mount) in its frame (byHand, e2e/station.ts).

const STATION_ID = HOOKE.id;
const piece = (name: string) => HOOKE.piece(`spring-${name}`);
/** The hook (world): 1.9 m up and 0.32 m out from the stand's centre. */
const HOOK = SPRING_HOOK;
const AT_STAND = AT_SPRING;
const FROM_STAND: Vec3 = [AT_STAND.x, 0, AT_STAND.z];
/** The stand's heading (°). */
const STAND_YAW = HOOKE.frame.degrees;
/** The rule's mount on the scale board (world). */
const RULE = RULE_AT;

// Hooke's law at rest, written out here: k·Δl = m·g, 0.5 kg on the 20 N/m spring.
const M = 0.5;
const K = 20;
const REST = (M * 9.81) / K; // 0.24525 m
/** The hanger's top (the spring's lower end) at rest: where it is taken hold of to draw it down. */
const HANGER: Vec3 = [HOOK[0], HOOK[1] - 0.2 - REST, HOOK[2]];

/** A player before the Hooke's law board. */
const SAVE = labSave([HOOKE.boardStand.x, 0, HOOKE.boardStand.z], HOOKE.board);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test("hooke's law by hand: assemble from its shelf, zero the rule, hang the masses, let go, read Δl, reload", async ({
  page,
}) => {
  test.setTimeout(2_700_000);

  // 1. The catalog lists it, not yet run to the end.
  await page.goto('/');
  const hooke = page.locator('.menu-catalog .menu-catalog-item[data-experiment="hookes-law"]');
  await page.getByRole('button', { name: 'Experiment catalog' }).click();
  await expect(hooke.locator('.menu-experiment')).toHaveText("Hooke's law");
  await expect(hooke.locator('.menu-run')).toHaveText('Not yet run to the end');
  await page.getByRole('button', { name: 'Back to the main menu' }).click();
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  // The save's view exactly, not the panel's whole degrees (sync): half a degree is 9 mm a metre
  // away, as much as the small parts aimed at here are wide.
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  await expectStation(
    page,
    'idle mass=0.5 stiffness=20 resolution=0.001 offset=0 damping=0.1 step 0/6',
  );

  // 2. The board.
  await use(page, aim, HOOKE.board, HOOKE.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/6');

  // 3. Out of order: the hanger before a spring is refused with the reason, kept in the hand, put
  // back on its shelf; then the spring, the rule, the hanger and a vane, in order.
  await take(page, aim, STAND, piece('hanger'));
  await page.keyboard.press('e');
  await expect(page.locator('.hud-toast.warn').last()).toHaveText(
    "First hang a spring on the stand's hook.",
  );
  await expectDebug(page, 'Holding', piece('hanger'));
  await putBack(page, aim, piece('hanger'), STAND);
  // Back to the stand: each fit walks to the shelf from there.
  await toStation(page, aim, STAND, slotOf(piece('hanger')));
  for (const name of ['k20', 'rule', 'hanger', 'vane-01']) {
    if (name !== 'rule') {
      await fit(page, aim, STAND, piece(name));
      continue;
    }
    // Phase N8d: the rule goes in one way only (its 0 at the top; end for end it is fitted wrong
    // and reads Δl backwards): squared to the stand, then E.
    const id = await take(page, aim, STAND, piece(name));
    await squareHeld(page, id, STAND_YAW);
    await aim.at(STAND.fitAt);
    await page.keyboard.press('e');
    await afterFrame(page);
    await expectDebug(page, 'Holding', '—');
  }
  await expectStation(page, 'configured mass=0.05 stiffness=20 .* step 2/6');

  // 4. Slotted masses: 50 g + 200 g + 100 g + 100 g on the 50 g hanger, 0.5 kg added up (0.3 kg,
  // then 0.4 kg — no setting: RUN would wait — then 0.5 kg).
  for (const name of ['mass-50g', 'mass-200g', 'mass-100g-1', 'mass-100g-2']) {
    await fit(page, aim, STAND, piece(name));
  }
  await expectStation(
    page,
    'configured mass=0.5 stiffness=20 resolution=0.001 offset=0 damping=0.1',
  );

  // 5. The rule slid 3 cm down onto its zero: adjusted, no notice will be raised.
  await approach(page, aim, AT_STAND.x, AT_STAND.z);
  const ruleAt: Vec3 = [RULE[0], RULE[1] + 0.03, RULE[2]];
  // Slid by the whole-pixel view move worked out for it (dragAlong): its step is checked to ±2 mm and a pixel of the view moves the rule millimetres here.
  await dragAlong(page, aim, ruleAt, [0, 1, 0], -0.03, 'Drag the Rule');
  await expectStation(page, 'configured .* step 3/6');

  // 6. The hanger drawn down 0.1 m and let go: RUN. It swings, then rests.
  const down: Vec3 = [HANGER[0], HANGER[1] - 0.1, HANGER[2]];
  await drag(page, aim, FROM_STAND, HANGER, down, 'Drag the Mass hanger');
  await expectStation(
    page,
    '(running|completed) mass=0.5 stiffness=20 resolution=0.001 offset=0.1',
  );
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not zeroed']);
  await expectStation(page, 'completed .* step 4/6', SPRING_RUN_MS);

  // 7. E on the rule: Δl at rest against m·g/k, and k = m·g/Δl.
  const panel = await openResults(page, aim, RULE_READ, piece('rule'));
  await expect(panel.locator('tr[data-result="extension"] .measured')).toContainText(
    REST.toFixed(3),
  );
  await expect(panel.locator('tr[data-result="stiffness"] .measured')).toContainText('20');
  // No motion sensor fitted: no graphs (a reading needs its instrument).
  await expect(panel.locator('svg[data-graph]')).toHaveCount(0);
  await expect(panel).toContainText('Fit the Motion sensor to see its graphs.');
  await expectStation(page, 'completed .* step 5/6');
  expect(errors).toEqual([]);

  // 8. Reload and Continue: the pieces come back fitted, the load still hung, no run.
  // On a tablet from the dock TD: the result beside its theory, the runs kept, the guide's steps.
  const tablet = await openTablet(page, aim, STAND, D_TABLET, roomMiddle(DYNAMICS));
  await expect(tabletPanel(page).locator('tr[data-result="extension"] .measured')).toContainText(
    REST.toFixed(3),
  );
  await expect(tabletPanel(page).locator('tr[data-result="extension"] .theory')).not.toBeEmpty();
  await closeTablet(page, aim, tablet, STAND);

  await aim.at(HOOKE.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(
    page,
    'configured mass=0.5 stiffness=20 resolution=0.001 offset=0 damping=0.1',
  );
  expect(errors).toEqual([]);
});
