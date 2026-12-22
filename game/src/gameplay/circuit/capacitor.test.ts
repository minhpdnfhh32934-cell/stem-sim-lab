import { describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { bootTestGame, lookAt, placePlayer } from '../../game/testing';
import { type BoardSpec, type MountedPart, minusPost, nodeAt, plusPost, readBoard } from './board';
import { BROKEN_KEY, CIRCUIT_KEY, RUPTURED_KEY } from './CircuitSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// An electrolytic capacitor driven wrong on the circuit bench (owner's request 2026-12-11), in the
// real Physics Lab: wired the wrong way round, or past its surge voltage, its dielectric breaks
// down, it heats, vents and bursts — and what is left of it is kept.

const H = 1 / 60;
const BOARD = 'physics-lab/circuit-trainer';
const CAP = 'physics-lab/rc-capacitor-2200';
const run = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / H); i++) game.update(H);
};

const part = (id: string, item: string, edge: number, flip = false): MountedPart => ({
  id,
  item,
  edge,
  flip,
  setting: 0,
  broken: false,
  ruptured: false,
});

async function lab(parts: MountedPart[], wires: [number, number][], volts: number) {
  const { game } = await bootTestGame({ content: oldPhysicsHall() });
  await game.newGame('researcher-male');
  game.state.world.entityStates[BOARD] = {
    [CIRCUIT_KEY]: JSON.stringify({ parts, wires, volts, burnt: false }),
  };
  await game.scenes.load('physics-lab');
  const incidents: GameEvents['CircuitIncident'][] = [];
  game.events.subscribe('CircuitIncident', (e) => incidents.push(e));
  const spec = game.world.entity(BOARD)?.item.circuitBoard as BoardSpec;
  const board = () => [...game.circuits.all()].find((b) => b.entity.id === BOARD)!;
  return { game, spec, board, incidents };
}

/** The trainer's grid is 7 × 4: edge 0 joins holes 0 (its + end, unturned) and 1. */
const SPEC = { cols: 7, rows: 4 } as BoardSpec;
/** The supply's + to hole `plus`, hole `minus` to its −. */
const fed = (plus: number, minus: number): [number, number][] => [
  [plusPost(SPEC), plus],
  [minus, minusPost(SPEC)],
];

describe('an electrolytic capacitor driven wrong', () => {
  it('wired the right way round on 12 V it stands open: no current, no heat, nothing happens', async () => {
    const { game, board, incidents } = await lab(
      [part(CAP, 'board-capacitor-2200', 0)],
      fed(0, 1),
      12,
    );
    expect(board().faults).toEqual([null]);
    run(game, 60);
    expect(incidents).toEqual([]);
    expect(game.circuits.supply(board()).amps).toBeCloseTo(0, 9);
    expect(board().partRise[0]).toBeCloseTo(0, 9);
  });

  it('wired backwards straight on the 12 V supply it breaks down, vents, then bursts', async () => {
    // + post → hole 1 (its − end), hole 0 (its +) → − post: 12 V the wrong way round.
    const { game, board, incidents } = await lab(
      [part(CAP, 'board-capacitor-2200', 0)],
      fed(1, 0),
      12,
    );
    expect(board().faults).toEqual(['reverse']);
    // Broken down it conducts as its 1.5 Ω: the supply holds its 3 A limit (12/1.5 = 8 A asked).
    const supply = game.circuits.supply(board());
    expect(supply.limited).toBe(true);
    expect(supply.amps).toBeCloseTo(3, 2);
    // 3 A × 4.5 V = 13.5 W into 3 J/K, 40 K/W: θ∞ = 540 K, τ = 120 s — it vents (60 K) at
    // 120·ln(540/480) ≈ 14.1 s and bursts (110 K) at 120·ln(540/430) ≈ 27.3 s.
    run(game, 13.6);
    expect(incidents).toEqual([]);
    run(game, 1);
    expect(incidents.map((i) => [i.what, i.cause, i.partId])).toEqual([
      ['venting', 'reverse', CAP],
    ]);
    expect(incidents[0]!.volts).toBeLessThan(-4); // the wrong way round
    expect(incidents[0]!.watts).toBeCloseTo(13.5, 0);
    run(game, 12.4);
    expect(incidents.map((i) => i.what)).toEqual(['venting']);
    run(game, 0.6);
    expect(incidents.map((i) => i.what)).toEqual(['venting', 'ruptured']);
    expect(incidents[1]!.cause).toBe('reverse');
    const burst = board().state.parts[0]!;
    expect(burst.broken).toBe(true);
    expect(burst.ruptured).toBe(true);
    // Burst open it carries nothing; what is left is saved as it is.
    expect(game.circuits.supply(board()).amps).toBeCloseTo(0, 9);
    const saved = readBoard(SPEC, game.entityStates.get(BOARD, CIRCUIT_KEY));
    expect(saved.parts[0]).toMatchObject({ broken: true, ruptured: true });
    run(game, 30);
    expect(incidents).toHaveLength(2); // once burst, never again
  });

  it('past its surge voltage (12 V supply + 12 V battery + 9 V cell = 33 V on a 25 V part) it bursts too', async () => {
    // Battery and cell turned round (their + at the higher hole): hole 0 at the supply's +12 V,
    // hole 1 at +24 V, hole 2 at +33 V — the capacitor's + — and hole 3 at the supply's −.
    const { game, board, incidents } = await lab(
      [
        part('physics-lab/part-battery-12v-1', 'part-battery-12v', 0, true),
        part('physics-lab/part-cell-9v-1', 'part-cell-9v', 1, true),
        part(CAP, 'board-capacitor-2200', 2),
      ],
      fed(0, 3),
      12,
    );
    expect(board().faults).toEqual([null, null, 'overvoltage']);
    run(game, 40);
    expect(incidents.map((i) => [i.what, i.itemId, i.cause])).toEqual([
      ['venting', 'board-capacitor-2200', 'overvoltage'],
      ['ruptured', 'board-capacitor-2200', 'overvoltage'],
    ]);
  });

  it('at 24 V forward, within its 28.75 V surge voltage, it stands', async () => {
    const { game, board, incidents } = await lab(
      [
        part('physics-lab/part-battery-12v-1', 'part-battery-12v', 0, true),
        part(CAP, 'board-capacitor-2200', 1),
      ],
      fed(0, 2),
      12,
    );
    expect(board().faults).toEqual([null, null]);
    run(game, 30);
    expect(incidents).toEqual([]);
  });

  it('backwards behind a 100 Ω resistor (as in the RC experiment) it only takes milliwatts', async () => {
    // 12 V on 100 Ω + 1.5 Ω: about 0.12 A, 0.02 W in the capacitor — it never vents.
    const { game, board, incidents } = await lab(
      [
        part('physics-lab/part-resistor-100-1', 'part-resistor-100', 0),
        part(CAP, 'board-capacitor-2200', 1, true),
      ],
      fed(0, 2),
      12,
    );
    expect(board().faults).toEqual([null, 'reverse']);
    run(game, 120);
    expect(incidents.filter((i) => i.itemId === 'board-capacitor-2200')).toEqual([]);
    expect(board().partRise[1]).toBeLessThan(2);
  });

  it('what is left is kept when taken off, and swapped for a sound one at the cabinet', async () => {
    const { game, board } = await lab([part(CAP, 'board-capacitor-2200', 0)], fed(1, 0), 12);
    run(game, 28);
    expect(board().state.parts[0]).toMatchObject({ broken: true, ruptured: true });
    // Take it off (aimed at its top): the remains in the hands, saved as such.
    placePlayer(game, [9.98, 0, 10.8]);
    const [x, z] = nodeAt(board().spec, 0);
    const [x1, z1] = nodeAt(board().spec, 1);
    lookAt(game, [9.98 - (x + x1) / 2, 0.97, 11.48 - (z + z1) / 2]);
    game.update(H);
    expect(game.interaction.perform(BOARD, 'take-off')).toBe(true);
    expect(game.interaction.heldId).toBe(CAP);
    expect(game.entityStates.get(CAP, BROKEN_KEY)).toBe(true);
    expect(game.entityStates.get(CAP, RUPTURED_KEY)).toBe(true);
    // Handed in: a sound one back on its shelf.
    expect(game.interaction.perform('physics-lab/circuit-cabinet', 'return-part')).toBe(true);
    expect(game.entityStates.get(CAP, BROKEN_KEY)).toBe(false);
    expect(game.entityStates.get(CAP, RUPTURED_KEY)).toBe(false);
    expect(game.world.entity(CAP)).toBeDefined();
  });
});
