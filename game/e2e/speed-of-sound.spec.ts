import { expect, type Page, test } from '@playwright/test';
import { type EntityStates, outOfStock, press } from './byHand';
import { TUBE as TUBE_STATION } from './station';
import {
  Aim,
  approach,
  continueFrom,
  EYE_HEIGHT,
  expectDebug,
  labSave,
  menuContinue,
  openResults,
  use,
} from './support';

// Phase N5-C in the real app: the speed of sound by hand at the resonance tube in the dark booth
// (its desk, dials, buttons, display and monitor gone). The booth's south aisle cannot be walked to
// from the hall (its bench rows' gaps are 0.5 m: the N5-C report), so this spec continues from a
// save of the stand assembled by hand — the tube clamped 3° off upright, the 440 Hz fork over its
// mouth, the rule beside it (the states SpeedOfSoundStation.test's Continue keeps) — and works it
// by hand: the board read, the tube turned upright in its clamp (F, three turns: D5's adjustment),
// the fork struck (E: RUN), the rule read (E), the fork damped (E: RESET). Reload and Continue: the
// assembly comes back. Written blind (no Playwright on the shared machine): points come from the
// items' mounts (resonance-tube-rig, turned π: its +x is the world's −x).

// N11 phase 3 (2026-12-15): at work on its own bench in the Oscillations & Waves room (e2e/station.ts
// `TUBE`, turned π as before), its parts on shelf SS beside it; the save stands before its board,
// the work done from its stand.
const STATION_ID = TUBE_STATION.id;
const piece = (name: string) => TUBE_STATION.piece(`tube-${name}`);
/** A point of the resonance tube stand from its box centre, as it stands at work. */
const on = (x: number, y: number, z: number) => TUBE_STATION.onApparatus(x, y, z);
const AT_BENCH = TUBE_STATION.stand;
const BOARD_FACE = TUBE_STATION.board;
/** The tube (its middle), the fork over the mouth, the rule beside the tube. */
const TUBE = on(-0.05, 0.015, 0);
const FORK = on(-0.05, 0.49, 0);
const RULE = on(-0.095, 0.015, 0.012);

const fitted = (mount: string, turn = 0) => ({ mount, slide: 0, turn, 'stock.out': true });
const STATES: EntityStates = {
  [STATION_ID]: {
    'param.frequency': 440,
    'param.temperature': 20,
    'param.rulerResolution': 0.001,
    'setup.tube': true,
    'setup.fork': true,
    'setup.scale': true,
  },
  [piece('glass')]: fitted(`${STATION_ID}/tube`, 3),
  [piece('fork-440')]: fitted(`${STATION_ID}/fork`),
  [piece('rule')]: fitted(`${STATION_ID}/scale`),
};
const SAVE = labSave([TUBE_STATION.boardStand.x, 0, TUBE_STATION.boardStand.z], BOARD_FACE, STATES);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test('the speed of sound by hand: tube upright, strike the 440 Hz fork, read L1, L2 and v, reload', async ({
  page,
}) => {
  test.setTimeout(600_000);
  const errors = await continueFrom(page, SAVE);
  outOfStock(page, Object.keys(STATES).slice(1));
  const aim = new Aim(page);
  // The save's view exactly, not the panel's whole degrees (sync): half a degree is 9 mm at the
  // rule, whose edge towards the player is 1 cm wide (the view met the tube's stand instead).
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  await expectStation(page, 'configured frequency=440 temperature=20 rulerResolution=0.001');
  await use(page, aim, BOARD_FACE, TUBE_STATION.boardId, 'Inspect');
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z);

  // 1. The tube turned upright in its clamp: three turns down (F; E turns it up).
  await press(page, aim, TUBE, piece('glass'), 'Turn the Resonance tube up', 'g', 3);
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not upright']);

  // 2. The fork struck (E): the water goes down past the second loud point.
  await press(page, aim, FORK, piece('fork-440'), 'Strike the tuning fork', 'e');
  await expectStation(page, '(running|completed) frequency=440');
  await expectStation(page, 'completed frequency=440', 90_000);

  // 3. E on the rule: v = f·2(L2 − L1) = 331.3·√(1 + 20/273.15) ≈ 343.2 m/s.
  const panel = await openResults(page, aim, RULE, piece('rule'));
  const v = parseFloat(
    (await panel.locator('tr[data-result="speedOfSound"] .measured').textContent()) ?? '',
  );
  expect(Math.abs(v - 331.3 * Math.sqrt(1 + 20 / 273.15))).toBeLessThan(1);
  await page.keyboard.press('Escape');

  // 4. The fork damped (E: RESET), ready to strike again.
  await press(page, aim, FORK, piece('fork-440'), 'Damp the tuning fork', 'e');
  await expectStation(page, 'configured frequency=440');
  expect(errors).toEqual([]);

  // 5. Reload and Continue: the tube, the fork and the rule come back fitted.
  await aim.at(TUBE_STATION.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured frequency=440');
  expect(errors).toEqual([]);
});
