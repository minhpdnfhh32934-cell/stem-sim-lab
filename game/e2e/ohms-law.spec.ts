import { expect, type Page, test } from '@playwright/test';
import { aimAtBox, pieceFor, putBack, squareHeld, take, wingHand } from './byHand';
import { circuitBench } from './circuitByHand';
import { continueInto, sceneSave } from './saves';
import { OHM, readBoard, WING_SCENE } from './station';
import {
  afterFrame,
  Aim,
  approach,
  expectDebug,
  handsFree,
  menuContinue,
  shot,
  use,
  type Vec3,
} from './support';

// Phase N2 in the real app: Ohm's law by hand, since Phase N11 at its own bench in Electricity with
// its parts on shelf OL beside it. Found in the catalog, reached by Continue from a save of a player
// standing at the bench (no developer jump), played with keyboard and mouse: read the board; the DC
// supply taken from shelf OL1, refused before the baseboard and put back on its shelf; the baseboard
// (OL2), the supply and the leads (OL1) taken and fitted on the work position (E aimed at its
// socket), the mat at work on the bench as the wing places it; turn the supply's knob to 12 V; the
// meters (OL2) set down on the bench (E) and zeroed there with their screws (a click turns down, G
// up); plug the switch (OL1), the ammeter, R1 = 100 Ω, R2 = 220 Ω (OL3) and the voltmeter into the
// baseboard (E) and lead them with the circuit system's own wiring (E on a hole, E on another) — R1
// and R2 side by side; close the switch (RUN). U, I and U/I against Ohm's and Kirchhoff's laws
// written out here; I1, I2, U1, U2 not offered (no meter in each branch: Q1). The switch opened and
// closed again (RESET, RUN); reload: the run marked in the catalog; Continue: the circuit comes
// back, no run. Every point is one of the bench's frame (e2e/station.ts).

const bench = circuitBench({ station: OHM, board: 'ohm-baseboard' });
const BOARD = bench.board;
const FACE = `${BOARD}#board`;
// Interaction targets (centres of what the player looks at), in the bench's frame.
const T = {
  /** The bench's free top right of the mat, where the meters are set down to be zeroed. */
  ammeter: bench.at(0.82, 0.926, -0.017),
  voltmeter: bench.at(0.82, 0.926, 0.333),
  /** The work mat's free front-right corner: a held piece is fitted where its step says. */
  mat: bench.at(0.5, 0.91, 0.383),
  /** The supply fitted at the mat's left (its front face). */
  supplyFitted: bench.at(-0.42, 0.97, 0.163),
  /** The fitted baseboard's front rim. */
  fittedRim: bench.rim,
} satisfies Record<string, Vec3>;
/**
 * Phase N8a: the work position's sockets (its mounts' `at`): a held piece is fitted on the socket
 * the aim meets (none: its own).
 */
const SOCKET = {
  board: bench.at(0.1, 0.925, 0.133),
  supply: bench.at(-0.42, 0.97, 0.083),
  leads: bench.at(0.52, 0.925, 0.253),
} satisfies Record<string, Vec3>;
const PIECE = {
  board: 'ohm-baseboard',
  supply: 'ohm-supply',
  leads: 'ohm-leads',
  ammeter: 'ohm-ammeter',
  voltmeter: 'ohm-voltmeter',
  switch: 'ohm-switch',
  r100: 'ohm-resistor-100-1',
  r220: 'ohm-resistor-220-1',
} as const;
const { hole, between, plus: PLUS, minus: MINUS, face } = bench;
const HAND = wingHand(OHM, T.mat);

// R1 ∥ R2 and I = U/R, written out here: 12 V across 100 Ω and 220 Ω in parallel.
const R = 1 / (1 / 100 + 1 / 220); // 68.75 Ω
const I = 12 / R;

/** A player at the bench, looking at the Ohm's law board. */
const SAVE = sceneSave(WING_SCENE, [OHM.stand.x, 0, OHM.stand.z], OHM.board);

async function expectStation(page: Page, pattern: string, timeout = 15_000) {
  await bench.expectStation(page, pattern, timeout);
}
/** The baseboard's circuit on the debug panel (listed before or after the free circuit bench's). */
async function expectCircuit(page: Page, pattern: string) {
  await expectDebug(page, 'Circuit', `(?:.*\\| )?${pattern}`);
}

/** Aims at a point of the baseboard's face and checks what E offers there, then presses it. */
async function on(page: Page, aim: Aim, point: Vec3, label: string) {
  await aim.at(point);
  await expectDebug(page, 'Focus', FACE);
  await expect(page.locator('.hud-prompt')).toContainText(label);
  await page.keyboard.press('e');
  await afterFrame(page);
}

/**
 * Takes a piece into the hands: from its shelf beside the bench, carried back to the bench, or,
 * set down on the bench already (a meter zeroed), from there (E).
 */
async function takePiece(page: Page, aim: Aim, piece: keyof typeof PIECE, from?: Vec3) {
  const id = OHM.piece(PIECE[piece]);
  if (from) {
    await approach(page, aim, OHM.stand.x, OHM.stand.z, 0.15);
    await use(page, aim, from, pieceFor(page, id), 'Grab');
    await expectDebug(page, 'Holding', pieceFor(page, id));
    return;
  }
  await take(page, aim, HAND, id);
}

/**
 * Holding a piece, fits it on the work position (Phase N8a): turned square to the mat, the right
 * way round (its heading the bench's), aimed at its socket (the board's place, the supply's, the
 * leads'), E.
 */
async function fitHeld(page: Page, aim: Aim, piece: keyof typeof SOCKET) {
  await squareHeld(page, OHM.piece(PIECE[piece]), OHM.frame.degrees);
  await aim.at(SOCKET[piece]);
  await expectDebug(page, 'Focus', `${OHM.room}/(circuit|ohm-baseboard)`);
  await expect(page.locator('.hud-prompt')).toContainText('Fit the');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectDebug(page, 'Holding', '—');
  await handsFree(page); // fitted with both hands: they come back first
}

/** Takes a part (from its shelf, or `from` the bench) and plugs it in between holes a and b (E). */
async function plug(
  page: Page,
  aim: Aim,
  piece: keyof typeof PIECE,
  a: number,
  b: number,
  from?: Vec3,
) {
  await takePiece(page, aim, piece, from);
  await on(page, aim, between(a, b), 'Plug it in here');
  await expectDebug(page, 'Holding', '—');
  await handsFree(page); // fitted with both hands: they come back first
}

/** A lead from one point of the face to another (E on each). */
async function lead(page: Page, aim: Aim, from: Vec3, to: Vec3) {
  await on(page, aim, from, 'Start a lead here');
  await on(page, aim, to, 'Connect the lead here');
}

test("ohm's law by hand: assemble, zero, wire in parallel, 12 V, close the switch, U/I, reload", async ({
  page,
}) => {
  test.setTimeout(1_200_000); // trips to the shelf beside the bench at a few frames a second
  await page.goto('/');
  const catalog = page.locator('.menu-catalog');
  const item = catalog.locator('.menu-catalog-item[data-experiment="ohms-law"]');
  await page.getByRole('button', { name: 'Experiment catalog' }).click();
  await expect(item.locator('.menu-place')).toHaveText(
    'Played in Physics Laboratory · Electricity',
  );
  await expect(item.locator('.menu-run')).toHaveText('Not yet run to the end');

  const errors = await continueInto(page, SAVE);
  const aim = new Aim(page);
  // The view exactly as saved, not read from the panel: it shows whole degrees, up to 0.5° off,
  // and at this slant 0.5° of pitch moves the aim 4 cm over the board's face — twice the reach of
  // a socket or post (2 cm): the leads' ends missed them (the parts' edges, 9 cm long, did not).
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  await expectDebug(page, 'Room', OHM.room);
  await expectStation(
    page,
    'idle voltage=6 resistance1=100 resistance2=220 configuration=1 step 0/6',
  );
  await expect(page.locator('.hud-objective')).toContainText("Ohm's law");

  // 1. The board on the wall.
  await readBoard(page, aim, OHM);
  await expect(page.locator('.hud-toast').last()).toContainText("Ohm's law — instructions");
  await expectStation(page, 'idle .* step 1/6');

  // 2. The supply before the baseboard is refused with the reason, kept in the hand, put back on
  // its shelf (E aimed at it: "Put it back on shelf OL1").
  await takePiece(page, aim, 'supply');
  await aim.at(T.mat);
  await page.keyboard.press('e');
  await expect(page.locator('.hud-toast.warn').last()).toHaveText(
    'First lay the baseboard on the work position.',
  );
  await expectDebug(page, 'Holding', pieceFor(page, OHM.piece(PIECE.supply)));
  await putBack(page, aim, OHM.piece(PIECE.supply), HAND);
  await approach(page, aim, OHM.stand.x, OHM.stand.z, 0.15);

  // 3. The baseboard (OL2), the supply, the leads fitted.
  await handsFree(page);
  await takePiece(page, aim, 'board');
  await expectDebug(page, 'Holding', BOARD);
  await fitHeld(page, aim, 'board');
  await takePiece(page, aim, 'supply');
  await fitHeld(page, aim, 'supply');
  // Phase N8a: its two leads plugged into the board's posts (its finishing actions, E each).
  const supply = OHM.piece(PIECE.supply);
  await use(page, aim, T.supplyFitted, supply, 'Plug the red lead into the + post');
  await use(page, aim, T.supplyFitted, supply, 'Plug the black lead into the − post');
  await takePiece(page, aim, 'leads');
  await fitHeld(page, aim, 'leads');

  // 4. The supply's knob to 12 V (6 → 12: one click up).
  await handsFree(page);
  await aimAtBox(page, aim, supply, 'turn-up');
  await expectDebug(page, 'Focus', supply);
  await expect(page.locator('.hud-prompt')).toContainText('Turn the DC power supply up');
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectStation(page, 'idle voltage=12 resistance1=100 resistance2=220 configuration=1');

  // 5. The meters fetched and set down on the bench (E aimed at its top, clear of the mat: nothing
  // there takes the meter, so E sets it down; G does nothing in the hands), zeroed there: the
  // ammeter's needle 1.5 divisions up (three clicks down), the voltmeter's 1 down (two turns up, G).
  for (const meter of ['ammeter', 'voltmeter'] as const) {
    await takePiece(page, aim, meter);
    await aim.at(T[meter]);
    await expect(page.locator('.hud-prompt')).toContainText('Set down');
    await page.keyboard.press('e');
    await afterFrame(page);
    await expectDebug(page, 'Holding', '—');
  }
  await approach(page, aim, OHM.stand.x, OHM.stand.z, 0.15);
  await handsFree(page);
  const ammeter = OHM.piece(PIECE.ammeter);
  const voltmeter = OHM.piece(PIECE.voltmeter);
  await aimAtBox(page, aim, ammeter, 'turn-down', { hint: T.ammeter });
  await expectDebug(page, 'Focus', ammeter);
  for (let i = 0; i < 3; i++) {
    await page.mouse.down();
    await page.mouse.up();
    await afterFrame(page);
  }
  await aimAtBox(page, aim, voltmeter, 'turn-up', { hint: T.voltmeter });
  await expectDebug(page, 'Focus', voltmeter);
  await expect(page.locator('.hud-prompt')).toContainText('Turn the Voltmeter 0–15 V up');
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('g');
    await afterFrame(page);
  }

  // 6. The parts plugged in: K on holes 0-1, the ammeter 1-2, R1 2-3, R2 7-8, the voltmeter 5-6.
  await plug(page, aim, 'switch', 0, 1);
  await expectCircuit(page, '1 parts 0 leads');
  await plug(page, aim, 'ammeter', 1, 2, T.ammeter);
  await plug(page, aim, 'r100', 2, 3);
  await plug(page, aim, 'r220', 7, 8);
  await plug(page, aim, 'voltmeter', 5, 6, T.voltmeter);
  await expectCircuit(page, '5 parts 0 leads');

  // 7. The leads: + → 0; R2 beside R1 (2 → 7, 8 → 3); 3 → −; the voltmeter across (2 → 5, 6 → 3).
  await approach(page, aim, OHM.stand.x, OHM.stand.z, 0.15);
  await lead(page, aim, PLUS, hole(0));
  await lead(page, aim, hole(2), hole(7));
  await lead(page, aim, hole(8), hole(3));
  await lead(page, aim, hole(3), MINUS);
  await lead(page, aim, hole(2), hole(5));
  await lead(page, aim, hole(6), hole(3));
  await expectCircuit(page, '5 parts 6 leads · 12\\.00 V 0\\.000 A');
  await expectStation(
    page,
    'configured voltage=12 resistance1=100 resistance2=220 configuration=2 step 3/6',
  );

  // 8. Close the switch: RUN. Zeroed, no notice; the run ends at 3 s with I = U/R.
  await on(page, aim, between(0, 1, 0.03), 'Close the switch');
  await expectStation(page, 'running');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not zeroed']);
  await expectStation(
    page,
    `completed .* networkVoltage=12.000 current=${I.toFixed(3)} resistance=${R.toFixed(3)} .* step 4/6`,
    60_000,
  );
  await aim.at(face(0.05, 0));
  await page.waitForTimeout(400);
  await shot(page, 'ohms-law-1-by-hand');

  // 9. E on the board's rim: U, I and U/I against theory; I1, I2, U1, U2 not offered (Q1).
  await aim.at(T.fittedRim);
  await expectDebug(page, 'Focus', BOARD);
  await expect(page.locator('.hud-prompt')).toContainText('Read the results');
  await page.keyboard.press('e');
  const panel = page.locator('.results-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('h2')).toContainText("Ohm's law");
  const result = (id: string) => panel.locator(`tr[data-result="${id}"]`);
  await expect(result('networkVoltage').locator('.measured')).toHaveText('12.000 V');
  await expect(result('current').locator('.theory')).toHaveText(`${I.toFixed(3)} A`);
  await expect(result('current').locator('.measured')).toHaveText(`${I.toFixed(3)} A`);
  await expect(result('resistance').locator('.theory')).toHaveText(`${R.toFixed(3)} Ω`);
  await expect(result('resistance').locator('.measured')).toHaveText(`${R.toFixed(3)} Ω`);
  await expect(result('current1')).toHaveCount(0);
  await expect(result('voltage1')).toHaveCount(0);
  await expect(panel.locator('svg[data-graph="current-time"]')).toBeVisible();
  await expectStation(page, 'completed .* step 5/6');
  await shot(page, 'ohms-law-2-results');

  // 10. The switch opened, closed again: RESET and a new run.
  await on(page, aim, between(0, 1, 0.03), 'Open the switch');
  await expect(panel).toBeHidden();
  await on(page, aim, between(0, 1, 0.03), 'Close the switch');
  await expectStation(page, 'running .* step 6/6');
  await expectStation(page, 'completed voltage=12', 60_000);
  expect(errors).toEqual([]);

  // 11. Reload (the game saves on leaving the page): the run marked in the catalog; Continue: the
  // circuit comes back on the fitted board, the settings kept, no run.
  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByRole('button', { name: 'Experiment catalog' }).click();
  await expect(item.locator('.menu-run')).toHaveText('Run completed');
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(
    page,
    'configured voltage=12 resistance1=100 resistance2=220 configuration=2',
  );
  await expectCircuit(page, '5 parts 6 leads');
  expect(errors).toEqual([]);
});
