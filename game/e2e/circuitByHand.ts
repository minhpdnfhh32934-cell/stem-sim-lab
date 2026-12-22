import { expect, type Page } from '@playwright/test';
import { aimAtBox, type HandStation, take, pieceFor, squareHeld, wingHand } from './byHand';
import type { WingStation } from './station';
import { afterFrame, type Aim, approach, expectDebug, handsFree, use, type Vec3 } from './support';

// Helpers for the circuit benches worked by hand (Phase N4-A: electrical power, a cell's EMF, the
// capacitor, as Ohm's law's), on top of `byHand.ts`: the baseboard taken from the station's shelf
// and fitted, parts plugged into its holes and led with the circuit system's own actions (E on a
// hole, E on another), parts worked (E) or their range switch turned (F). Since Phase N11 each bench
// stands in Electricity with its own parts shelf beside it (e2e/station.ts); every point is one of
// the bench's frame (x along it, z out to its front): the work mat 0.133 m before the bench's
// centre line, the board fitted 0.1 m right of the mat's centre, its face 0.94 m up, 5 × 3 holes 9 cm
// apart (lab-placements.json, items.json).

/** One circuit bench: its station (OL, CE, EP or CP) and its baseboard's placement id. */
export interface CircuitBenchE2e {
  readonly station: WingStation;
  readonly board: string;
}

/** The work mat's centre before the bench's centre line (m, the bench frame's z). */
const MAT_Z = 0.1333;

export function circuitBench(bench: CircuitBenchE2e) {
  const S = bench.station;
  const station = S.id;
  const board = S.piece(bench.board);
  /** A point of the fitted board's face: (x, z) from its centre, 0.94 m up. */
  const face = (x: number, z: number): Vec3 => S.at(0.1 + x, 0.94, MAT_Z + z);
  const hole = (n: number) =>
    face(0.04 + ((n % 5) - 2) * 0.09, 0.02 + (Math.floor(n / 5) - 1) * 0.09);
  const between = (a: number, b: number, over = 0): Vec3 => {
    const [ax, ay, az] = hole(a);
    const [bx, , bz] = hole(b);
    return [(ax + bx) / 2, ay + over, (az + bz) / 2];
  };
  /** Before the bench, facing the work position. */
  const stand = S.stand;
  // The mat's free front-right corner: aimed at to fit a held piece.
  const hand: HandStation = wingHand(S, S.at(0.5, 0.91, MAT_Z + 0.25));
  /** Aimed at a point of the face: what E offers there checked, then E. */
  const on = async (page: Page, aim: Aim, point: Vec3, label: string, key: 'e' | 'g' = 'e') => {
    await aim.at(point);
    // The baseboard its shelf handed out.
    await expectDebug(page, 'Focus', `${pieceFor(page, board)}#board`);
    await expect(page.locator('.hud-prompt')).toContainText(label);
    await page.keyboard.press(key);
    await afterFrame(page);
  };
  /** The heading (°) a piece is squared to before it goes on the mat: the bench's own. */
  const square = S.frame.degrees;
  return {
    station,
    board,
    hand,
    stand,
    hole,
    between,
    face,
    plus: face(-0.2, -0.09),
    minus: face(-0.2, 0.09),
    /** The board's near rim (E on it reads the results). */
    rim: face(0, 0.175),
    /** A point of the bench frame (x along it, z out to its front). */
    at: (x: number, y: number, z: number) => S.at(x, y, z),
    on,
    /** The baseboard fetched from the station's shelf (Phase N7b) and fitted (E at the mat). */
    async fitBoard(page: Page, aim: Aim) {
      const id = await take(page, aim, hand, board);
      // Phase N8d: fitted in detail — turned square to the mat with the wheel first, the right way
      // round as Ohm's law's: half a turn would fit too (`symmetric`), but its posts would then be
      // at the mat's right, and this helper's points (posts, holes) are the board's lying the right
      // way round (GPU 2026-12-04: a lead at `plus` met no post).
      await squareHeld(page, id, square);
      await aim.at(hand.fitAt);
      await expectDebug(page, 'Focus', station);
      await page.keyboard.press('e');
      await afterFrame(page);
      await expectDebug(page, 'Holding', '—');
      await handsFree(page); // fitted with both hands: they come back first
    },
    /**
     * A piece fetched from its shelf and fitted on the work position, squared to the mat first
     * (Phase N8d). `turned`: half a turn off (a capacitor's sensor fitted the wrong way round).
     */
    async fit(page: Page, aim: Aim, piece: string, turned = false) {
      const id = await take(page, aim, hand, S.piece(piece));
      await squareHeld(page, id, turned ? square + 180 : square, !turned);
      await aim.at(hand.fitAt);
      await expectDebug(page, 'Focus', station);
      await page.keyboard.press('e');
      await afterFrame(page);
      await expectDebug(page, 'Holding', '—');
      await handsFree(page); // fitted with both hands: they come back first
    },
    /**
     * The fitted supply's two leads plugged into the board's posts (Phase N8d: its finishing actions,
     * E each, the red one first); not plugged in, the board is not fed.
     */
    async plugSupply(page: Page, aim: Aim, piece: string) {
      const at = S.at(-0.42, 0.97, MAT_Z + 0.03);
      const id = pieceFor(page, S.piece(piece));
      await use(page, aim, at, id, 'Plug the red lead into the + post');
      await use(page, aim, at, id, 'Plug the black lead into the − post');
    },
    /** A part fetched (or `from` where it was set down) and plugged in between holes a and b. */
    async plug(page: Page, aim: Aim, piece: string, a: number, b: number, from?: Vec3) {
      if (from) {
        await approach(page, aim, stand.x, stand.z, 0.15);
        await use(page, aim, from, pieceFor(page, S.piece(piece)), 'Grab');
      } else {
        await take(page, aim, hand, S.piece(piece));
      }
      await on(page, aim, between(a, b), 'Plug it in here');
      await expectDebug(page, 'Holding', '—');
      await handsFree(page); // fitted with both hands: they come back first
    },
    /** A lead from one point of the face to another. */
    async lead(page: Page, aim: Aim, from: Vec3, to: Vec3) {
      await on(page, aim, from, 'Start a lead here');
      await on(page, aim, to, 'Connect the lead here');
    },
    /**
     * A meter fetched, set down on the bench at `at` (E: nothing there takes it; Phase N8a, G does
     * nothing in the hands) and zeroed there with its screw: `clicks` turns down (a click) or,
     * negative, up (G).
     */
    async zero(page: Page, aim: Aim, piece: string, at: Vec3, clicks: number) {
      await take(page, aim, hand, S.piece(piece));
      await aim.at(at);
      await expect(page.locator('.hud-prompt')).toContainText('Set down');
      await page.keyboard.press('e');
      await afterFrame(page);
      await expectDebug(page, 'Holding', '—');
      await approach(page, aim, stand.x, stand.z, 0.15);
      await handsFree(page);
      await aimAtBox(page, aim, S.piece(piece), clicks > 0 ? 'turn-down' : 'turn-up', {
        hint: at,
      });
      await expectDebug(page, 'Focus', pieceFor(page, S.piece(piece)));
      for (let i = 0; i < Math.abs(clicks); i++) {
        if (clicks > 0) {
          await page.mouse.down();
          await page.mouse.up();
        } else await page.keyboard.press('g');
        await afterFrame(page);
      }
    },
    /** The station's line on the debug panel. */
    async expectStation(page: Page, pattern: string, timeout = 15_000) {
      await expect(page.locator('.debug-text')).toContainText(
        new RegExp(`Station:\\s+${station} ${pattern}`),
        { timeout },
      );
    },
  };
}
