import { expect, type Page, test } from '@playwright/test';
import { aimAtBox, type EntityStates, outOfStock, press } from './byHand';
import { SOUND } from './station';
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

// Phase N5-C in the real app: the frequency of a sound by hand at the oscilloscope bench in the
// dark booth (its desk, dials, buttons, display and monitor gone). The booth's south aisle cannot
// be walked to from the hall (its bench rows' gaps are 0.5 m: the N5-C report), so this spec
// continues from a save of the bench assembled by hand — the 512 Hz fork on its box, the microphone
// before it (its offset screw 2 turns up), the oscilloscope with it plugged in, the cursor readout
// on it (the states SoundFrequencyStation.test's Continue keeps) — and works it by hand: the board
// read, the trace centred (two clicks down on the microphone's screw: D5's adjustment), the time
// base turned to 1 ms a division (E), the fork struck (E: RUN), the readout read (E). Reload and
// Continue: the assembly comes back. Written blind (no Playwright on the shared machine): points
// come from the items' mounts (oscilloscope-bench, turned π). N11 phase 3 (2026-12-15): at work on
// its own bench in the Oscillations & Waves room (e2e/station.ts `SOUND`, turned π as before), its
// parts on shelf SF beside it; the save stands before its board, the work done from its stand.

const STATION_ID = SOUND.id;
const piece = (name: string) => SOUND.piece(`sound-${name}`);
/** A point of the oscilloscope bench from its box centre, as it stands at work. */
const on = (x: number, y: number, z: number) => SOUND.onApparatus(x, y, z);
const AT_BENCH = SOUND.stand;
const BOARD_FACE = SOUND.board;
const FORK = on(-0.24, 0.025, 0);
const READOUT = on(0.12, 0.125, 0.02);

const fitted = (mount: string, turn = 0) => ({ mount, slide: 0, turn, 'stock.out': true });
const STATES: EntityStates = {
  [STATION_ID]: {
    'param.frequency': 512,
    'param.timeBase': 0.0005,
    'param.periodResolution': 0.00005,
    'setup.fork': true,
    'setup.microphone': true,
    'setup.scope': true,
    'setup.readout': true,
  },
  [piece('fork-512')]: fitted(`${STATION_ID}/fork`),
  [piece('microphone')]: fitted(`${STATION_ID}/mic`, 2),
  // Phase N8d: the scope's two finishing actions done (the microphone's lead in INPUT, the fine knob
  // in CAL: `finish` 2, none wrong); undone, the run would read a flat line / 1.25 × the frequency.
  [piece('scope')]: { ...fitted(`${STATION_ID}/scope`), finish: 2 },
  [piece('readout')]: fitted(`${STATION_ID}/readout`),
};
const SAVE = labSave([SOUND.boardStand.x, 0, SOUND.boardStand.z], BOARD_FACE, STATES);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await expectDebug(page, 'Station', `${STATION_ID} ${pattern}`, timeout);
}

test('the frequency of a sound by hand: centre the trace, 1 ms/div, strike, read T and f, reload', async ({
  page,
}) => {
  test.setTimeout(600_000);
  const errors = await continueFrom(page, SAVE);
  outOfStock(page, Object.keys(STATES).slice(1));
  const aim = new Aim(page);
  await aim.sync();
  await expectStation(page, 'configured frequency=512 timeBase=0.0005 periodResolution=0.00005');
  await use(page, aim, BOARD_FACE, SOUND.boardId, 'Inspect');
  await approach(page, aim, AT_BENCH.x, AT_BENCH.z);

  // 1. The trace centred: the microphone's offset screw clicked down twice (left button).
  await aimAtBox(page, aim, piece('microphone'), 'turn-down');
  await expectDebug(page, 'Focus', piece('microphone'));
  for (let i = 0; i < 2; i++) {
    await page.mouse.down();
    await page.mouse.up();
    await afterFrame(page);
  }

  // 2. The time base turned up to 1 ms a division (E on the oscilloscope's time-base knob).
  await aimAtBox(page, aim, piece('scope'), 'turn-up');
  await expectDebug(page, 'Focus', piece('scope'));
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Oscilloscope up');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, 'configured frequency=512 timeBase=0.001');

  // 3. The fork struck (E): its tone rings 2 s.
  await press(page, aim, FORK, piece('fork-512'), 'Strike the tuning fork', 'e');
  await expectStation(page, '(running|completed) frequency=512');
  await expectStation(page, 'completed frequency=512', 60_000);
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not centred']);

  // 4. E on the cursor readout: T = 1/512 s ≈ 1.95 ms, f = 512 Hz (its 0.05 ms step).
  const panel = await openResults(page, aim, READOUT, piece('readout'));
  const f = parseFloat(
    (await panel.locator('tr[data-result="frequency"] .measured').textContent()) ?? '',
  );
  expect(Math.abs(f - 512)).toBeLessThan(15);
  expect(errors).toEqual([]);

  // 5. Reload and Continue: the pieces come back fitted, the time base kept.
  await aim.at(SOUND.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured frequency=512 timeBase=0.001');
  expect(errors).toEqual([]);
});
