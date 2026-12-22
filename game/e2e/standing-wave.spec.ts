import { expect, type Page, test } from '@playwright/test';
import { aimAtBox, dragAlong, type EntityStates, outOfStock } from './byHand';
import { STRING } from './station';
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
  use,
} from './support';

// Phase N5-C in the real app: standing waves by hand at the string bench in the dark booth (its
// desk, dials, buttons, display and monitor gone). The booth's south aisle, where the bench is
// worked from, cannot be walked to from the hall (every gap of its bench rows is 0.5 m: see the
// N5-C report), so this spec continues from a save of the bench assembled by hand — the entity
// states a hand assembly keeps, as the unit test's Continue (StandingWaveStation.test) — and works
// it by hand: the board read, the pulley dragged level (left button: D5's adjustment), the signal
// generator's knob turned to 3 loops (F), the generator switched on (E: RUN), the rule read (E).
// Reload and Continue: the assembly comes back fitted. Phase N8d: the save also carries the finish
// states of the vibration generator's clamp screw and lead. Written blind (no Playwright on the shared
// machine): points come from the items' mounts (string-vibrator, unturned) and the placements.

// N11 phase 3 (2026-12-15): at work on its own bench in the Oscillations & Waves room (e2e/station.ts
// `STRING`; its local +z towards the player, as before), its parts on shelf SW beside it; the save
// stands before its board, the work done from its stand.
const STATION_ID = STRING.id;
const piece = (name: string) => STRING.piece(`string-${name}`);
/** A point of the string bench from its box centre, as it stands at work. */
const on = (x: number, y: number, z: number) => STRING.onApparatus(x, y, z);
const AT_BENCH = STRING.stand;
const BOARD_FACE = STRING.board;
/**
 * The pulley on its post (15 mm high until slid level), 25 mm under its middle: the string fitted on
 * it is a 4 × 2 × 4 cm box at the very middle (track-string on the pulley's `string` mount at
 * [0, 0, 0]), so a view at the middle took the string. The generator, the rule.
 */
const PULLEY = (slide: number) => on(0.525, 0.055 + slide - 0.025, 0);
const RULE = on(0, -0.195, 0.14);

/** A piece out of its cabinet, fitted on `mount` ("<holder id>/<mount id>"). */
const fitted = (mount: string, slide = 0) => ({ mount, slide, turn: 0, 'stock.out': true });

/** The string bench assembled by hand: 200 g hung (the hanger and one mass), not yet levelled. */
const STATES: EntityStates = {
  [STATION_ID]: {
    'param.loops': 2,
    'param.hangingMass': 0.2,
    'param.rulerResolution': 0.001,
    'setup.vibrator': true,
    'setup.pulley': true,
    'setup.string': true,
    'setup.hanger': true,
    'setup.masses': true,
    'setup.generator': true,
    'setup.rule': true,
  },
  // Phase N8d: the generator's clamp screw tightened and its lead plugged into the signal generator
  // (each piece's one finishing action done, `finish` 1, none wrong); undone, the run would be flagged.
  [piece('vibrator')]: { ...fitted(`${STATION_ID}/vibrator`), finish: 1 },
  [piece('pulley')]: fitted(`${STATION_ID}/pulley`, 0.015),
  [piece('cord')]: fitted(`${piece('pulley')}/string`),
  [piece('hanger')]: fitted(`${piece('cord')}/hook`),
  [piece('mass-1')]: fitted(`${piece('hanger')}/mass-1`),
  [piece('generator')]: { ...fitted(`${STATION_ID}/generator`), finish: 1 },
  [piece('rule')]: fitted(`${STATION_ID}/rule`),
};
const SAVE = labSave([STRING.boardStand.x, 0, STRING.boardStand.z], BOARD_FACE, STATES);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test('standing waves by hand: level the string, 3 loops, switch on, read f_n, λ and v, reload', async ({
  page,
}) => {
  test.setTimeout(600_000);
  const errors = await continueFrom(page, SAVE);
  outOfStock(page, Object.keys(STATES).slice(1));
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(page, 'configured loops=2 hangingMass=0.2 rulerResolution=0.001');
  await use(page, aim, BOARD_FACE, STRING.boardId, 'Inspect');
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z);

  // 1. The pulley dragged down its post until the string is level (D5: its notice goes).
  // Slid by the whole-pixel view move worked out for it (dragAlong): its step is checked to ±2 mm and a pixel of the view moves the pulley millimetres here.
  await dragAlong(page, aim, PULLEY(0.015), [0, 1, 0], -0.015, 'Drag the Bench pulley');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not level']);

  // 2. The signal generator's knob turned up to 3 loops (E on knob), then switched on (E on rocker).
  await aimAtBox(page, aim, piece('generator'), 'turn-up');
  await expectDebug(page, 'Focus', piece('generator'));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Signal generator up');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, 'configured loops=3 hangingMass=0.2');
  await aimAtBox(page, aim, piece('generator'), 'switch-on');
  await expectDebug(page, 'Focus', piece('generator'));
  await expect(page.locator('.hud-prompt')).toContainText('Switch on the Signal generator');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, '(running|completed) loops=3');
  await expectStation(page, 'completed loops=3', 60_000);

  // 3. E on the rule: f_n = 3·√(T/μ)/(2L) with T = 0.2 kg × 9.81 m/s², μ = 1.0 g/m, L = 1 m.
  const panel = await openResults(page, aim, RULE, piece('rule'));
  const f = parseFloat(
    (await panel.locator('tr[data-result="resonantFrequency"] .measured').textContent()) ?? '',
  );
  expect(Math.abs(f - (3 * Math.sqrt((0.2 * 9.81) / 0.001)) / 2)).toBeLessThan(0.5);
  await expect(panel.locator('tr[data-result="wavelength"]')).toBeVisible();
  expect(errors).toEqual([]);

  // 4. Reload and Continue: the pieces come back fitted, the generator off, n kept.
  await aim.at(STRING.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured loops=3 hangingMass=0.2');
  expect(errors).toEqual([]);
});
