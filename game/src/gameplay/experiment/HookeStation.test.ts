import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import { readings } from '../../simulation/measurement';
import { SERVES_KEY } from './assembly';
import { springExtension, type SpringView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Hooke's law by hand (Phase N3): the spring stand's desk, dials, buttons, display and monitor are
// gone; a spring chosen from the springs box (its k on its label), the rule, the mass hanger with
// slotted masses added up (in any order: RUN waits until they make a load of the model's) and a
// damping vane (its ζ on its label) are taken from the hall's cabinets and fitted; the rule zeroed
// at the unloaded pointer (an adjustment: never a gate for RUN, D5); RUN by letting go of the
// hanger drawn down to y₀. The model, its inputs and its results are those of the desk station.

const H = 1 / 60;
const LAB = 'physics-lab';
/** The spring stand is in the tall-rig corner of the Physics hall. */
const CORNER = 'pendulum-bay';
const at = (id: string) => `${CORNER}/${id}`;
const STAND = at('spring');
/** Its hook (world): the item's hook from its base, the stand at (28.1, 0, −11.3), unturned. */
const HOOK: Vec3 = [28.1, 1.9, -10.98];
const L0 = 0.2;
/** Before the stand, where its desk stood. */
const AT_STAND: Vec3 = [28.1, 0, -10.2];
/** From the north wall's cabinets into the corner, clear of the hall's stations, to the stand. */
const FROM_CABINETS: readonly Vec3[] = [
  [21.6, 0, -10.2],
  [21.6, 0, -4],
  [25.9, 0, -2.9],
  [27.2, 0, -6.5],
  [27.75, 0, -9.6],
  AT_STAND,
];
const PIECES = {
  spring5: 'spring-k5',
  spring20: 'spring-k20',
  spring50: 'spring-k50',
  rule: 'spring-rule',
  hanger: 'spring-hanger',
  m50: 'spring-mass-50g',
  m100a: 'spring-mass-100g-1',
  m100b: 'spring-mass-100g-2',
  m200: 'spring-mass-200g',
  m500: 'spring-mass-500g',
  kg1a: 'spring-mass-1kg-1',
  kg1b: 'spring-mass-1kg-2',
  kg2: 'spring-mass-2kg',
  vane01: 'spring-vane-01',
  vane005: 'spring-vane-005',
  sensor: 'spring-motion-sensor',
} as const;
type PieceName = keyof typeof PIECES;
/** The hanger and these: 0.5 kg, at rest 0.245 m on the 20 N/m spring (room to swing either way). */
const HALF_KG: readonly PieceName[] = ['m50', 'm200', 'm100a', 'm100b'];
const RULE_NOTICE =
  'The rule is not zeroed at the unloaded pointer: its 0 stands off the mark, so the pointer already reads that much with nothing hanging and every length and extension the rule gives carries it (k = m·g/Δl comes out wrong).';
/** Phase N8d: the pieces fitted in detail (their steps' `fit`) and the sockets they are aimed at. */
const DETAILED: Partial<Record<PieceName, string>> = { rule: 'rule' };

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): SpringView => {
  const station = game.stations.view(STAND);
  if (station?.kind !== 'spring') throw new Error(`${STAND} is not a spring station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game, dt = H) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(dt);
};
const entity = (game: Game, piece: PieceName) => game.world.entity(at(PIECES[piece]))!;
const close = (a: readonly number[], b: readonly number[], digits = 5) =>
  a.forEach((v, i) => expect(v, `component ${i}`).toBeCloseTo(b[i] ?? NaN, digits));

/** Hooke's law at rest, written out independently of the model: k·Δl = m·g. */
const stretch = (m: number, k: number) => (m * 9.81) / k;

/** New game, then the developer jump to the Physics Lab (setup only). */
async function lab(storage = new MemorySaveStorage()) {
  const booted = await bootTestGame({ storage, content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  await booted.game.scenes.load(LAB);
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  const notices: string[] = [];
  booted.game.events.subscribe('ExperimentNotice', ({ text }) => notices.push(text));
  return { ...booted, blocked, notices };
}

/**
 * Takes a piece into the hands: from its cabinet's shelf and carried into the corner, or, out of
 * the stock already, off the floor before the stand.
 */
function take(game: Game, piece: PieceName): void {
  const id = at(PIECES[piece]);
  if (game.interaction.heldId === id) return; // still in hand (a fit refused)
  if (game.stock.isStored(id)) {
    takeFromShelf(game, id);
    frames(game, 0.5); // up out of the cabinet into the hands, clear of its open doors
    walk(game, FROM_CABINETS);
  } else {
    placePlayer(game, AT_STAND);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  frames(game, 0.1);
}

/**
 * Takes a piece and fits it, aimed at the stand (its step decides where it goes): true if done. A
 * piece fitted in detail (Phase N8d) is aimed at its socket and turned `quarter` quarter turns from
 * square (0: the right way round) first.
 */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  placePlayer(game, AT_STAND);
  frames(game, 0.1);
  const socket = DETAILED[piece];
  if (socket) {
    aimAtMount(game, STAND, socket);
    turnHeldTo(game, STAND, quarter);
    aimAtMount(game, STAND, socket);
  }
  const done = act(game, STAND, 'attach');
  frames(game, 0.1);
  return done;
}

/** Puts what is held down on the floor before the stand. */
function putDown(game: Game): void {
  game.interaction.drop();
  frames(game, 0.5);
}

const slideRule = (game: Game, value: number) =>
  game.stations.slideByHand(at(PIECES.rule), 'slide', value);
const draw = (game: Game, metres: number) =>
  game.stations.slideByHand(at(PIECES.hanger), 'draw', metres);
const letGo = (game: Game) => game.stations.letGo(at(PIECES.hanger), 'draw');
/** Drawn down to `y0` (snapped to the model's presets) and let go: RUN. */
const release = (game: Game, y0: number) => {
  expect(draw(game, y0)).toBe(true);
  letGo(game);
};

/** The stand assembled with `spring`, the rule (zeroed unless asked not), hanger, vane and masses. */
async function assembled(
  options: {
    spring?: PieceName;
    masses?: readonly PieceName[];
    vane?: PieceName;
    sensor?: boolean;
    zeroed?: boolean;
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const { game } = booted;
  const pieces: PieceName[] = [
    options.spring ?? 'spring20',
    'rule',
    'hanger',
    options.vane ?? 'vane01',
    ...(options.masses ?? []),
    ...(options.sensor ? (['sensor'] as const) : []),
  ];
  for (const piece of pieces) expect(fit(game, piece), piece).toBe(true);
  if (options.zeroed !== false) expect(slideRule(game, 0)).toBe(true);
  placePlayer(game, AT_STAND);
  return booted;
}

describe("Hooke's law by hand: assembly", () => {
  it('starts unassembled at its stand: no desk, the pieces in the cabinets, RUN waits for the first step', async () => {
    const { game } = await lab();
    for (const gone of [
      'spring-desk',
      'dial-mass',
      'dial-stiffness',
      'dial-ruler',
      'dial-offset',
      'dial-damping',
      'spring-run',
      'spring-stop',
      'spring-reset',
      'spring-display',
      'spring-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe("First hang a spring on the stand's hook.");
    expect(v.assembled).toEqual(['frame']);
    // Nothing read without its instrument: only the load the masses themselves give (m·g).
    expect([...(v.offered?.results ?? [])]).toEqual(['load']);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    expect(v.naturalLength).toBe(L0);
    expect(v.elasticLimit).toBe(0.6);
    // Nothing hangs: the stand draws no spring, no hanger, no rule.
    expect(v.hung).toEqual({ spring: false, hanger: false, rule: null, ruleQuarter: 0 });
    expect(v.held).toBe(0);
    // Each piece on its shelf, in stock: springs C4, rule A2, hanger and masses B4, vanes B2,
    // the motion sensor A3 (the shared sensors' slot: Phase N3, interchangeable pieces).
    const shelves: Record<PieceName, string> = {
      spring5: 'C4',
      spring20: 'C4',
      spring50: 'C4',
      rule: 'A2',
      hanger: 'B4',
      m50: 'B4',
      m100a: 'B4',
      m100b: 'B4',
      m200: 'B4',
      m500: 'B4',
      kg1a: 'B4',
      kg1b: 'B4',
      kg2: 'B4',
      vane01: 'B2',
      vane005: 'B2',
      sensor: 'A3',
    };
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(shelves[name]);
    }
    // The springs box: each spring its own place on the shelf, so the one wanted is the one taken.
    const springSlots = new Set(
      (['spring5', 'spring20', 'spring50'] as const).map(
        (s) => game.stock.slotOf(at(PIECES[s]))?.key,
      ),
    );
    expect(springSlots.size).toBe(3);
  });

  it('fits each piece where its step puts it; the spring sets k from its label; out of order it is refused', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'hanger')).toBe(false);
    expect(blocked.at(-1)).toBe("First hang a spring on the stand's hook.");
    expect(game.interaction.heldId).toBe(at(PIECES.hanger)); // still in the hand
    putDown(game);
    expect(fit(game, 'spring50')).toBe(true);
    expect(session(game).parameters.stiffness).toBe(50); // its label
    expect(game.entityStates.get(STAND, 'param.stiffness')).toBe(50);
    expect(view(game).hung).toEqual({ spring: true, hanger: false, rule: null, ruleQuarter: 0 });
    // Drawn by the stand from its hook at its natural length: hidden, posed along it.
    expect(game.entityStates.get(at(PIECES.spring50), 'drawn')).toBe(true);
    close(entity(game, 'spring50').pose.position, [HOOK[0], HOOK[1] - L0 / 2, HOOK[2]]);
    expect(fit(game, 'hanger')).toBe(true);
    // The hanger alone is the load (50 g): at rest the spring stretches m·g/k, hanger at its end.
    expect(session(game).parameters.mass).toBe(0.05);
    const rest = stretch(0.05, 50);
    expect(view(game).held).toBeCloseTo(rest, 12);
    close(entity(game, 'hanger').pose.position, [HOOK[0], HOOK[1] - L0 - rest - 0.055, HOOK[2]]);
    expect(fit(game, 'rule')).toBe(true);
    // The rule clipped 3 cm off its zero until it is slid there.
    expect(view(game).hung?.rule).toBeCloseTo(0.03, 12);
    // The vane under the hanger, as itself (not drawn by the stand), going with it.
    expect(fit(game, 'vane005')).toBe(true);
    expect(session(game).parameters.damping).toBe(0.05);
    expect(game.entityStates.get(at(PIECES.vane005), 'drawn')).toBe(false);
    const vane = entity(game, 'vane005').pose.position;
    close(vane, [HOOK[0], HOOK[1] - L0 - rest - 0.055 - 0.1, HOOK[2]]);
    expect(view(game).runBlock).toBeNull();
    // Taken off: refused while something hangs from it; its step is to do again.
    expect(act(game, at(PIECES.spring50), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Slotted mass hanger, 50 g off it first.');
    expect(act(game, at(PIECES.vane005), 'detach')).toBe(true);
    frames(game, 0.1);
    expect(game.interaction.heldId).toBe(at(PIECES.vane005));
    expect(game.entityStates.get(STAND, 'setup.vane')).toBe(false);
    expect(view(game).runBlock).toBe('Clip a damping vane under the hanger first.');
  });

  it('adds up the masses on the hanger in any order; RUN waits until they are a load of the model', async () => {
    const { game, blocked } = await assembled({ spring: 'spring50' });
    const m = () => session(game).parameters.mass;
    expect(m()).toBe(0.05);
    // 50 g hanger + 200 g = 0.25 kg: no setting, but hung — the load stays, RUN says why.
    expect(fit(game, 'm200')).toBe(true);
    expect(m()).toBe(0.05);
    const why =
      'What hangs adds up to 0.25 kg: no setting of m. Hang or take off masses until it is one.';
    expect(view(game).runBlock).toBe(why);
    release(game, 0);
    expect(session(game).run).toBeNull();
    expect(blocked.at(-1)).toBe(why);
    // + 50 g: 0.3 kg, a preset — the load is what hangs.
    expect(fit(game, 'm50')).toBe(true);
    expect(m()).toBe(0.3);
    expect(game.entityStates.get(STAND, 'param.mass')).toBe(0.3);
    expect(view(game).runBlock).toBeNull();
    for (const [piece, total] of [
      ['m100a', 0.3], // 0.4 kg is no setting: as it was
      ['m100b', 0.5],
      ['m500', 1],
      ['kg1a', 2],
      ['kg1b', 3],
      ['kg2', 5],
    ] as const) {
      expect(fit(game, piece), piece).toBe(true);
      expect(m(), piece).toBe(total); // a preset of the model's, exactly
    }
    // The slotted masses stack on the hanger, each as itself, going with it.
    expect(game.entityStates.get(at(PIECES.m50), 'drawn')).toBe(false);
    expect(game.entityStates.get(at(PIECES.m50), 'mount')).toMatch(/spring-hanger\/slot-\d$/);
    // Off again: 3 kg, a setting; then 2.8 kg, none — the load stays as it was and RUN says why.
    expect(act(game, at(PIECES.kg2), 'detach')).toBe(true);
    putDown(game);
    expect(m()).toBe(3);
    expect(act(game, at(PIECES.m200), 'detach')).toBe(true);
    putDown(game);
    expect(m()).toBe(3);
    expect(view(game).runBlock).toContain('What hangs adds up to 2.8 kg');
    // Neither the hanger nor a mass turns a setting: masses are only hung.
    expect(game.entityStates.get(at(PIECES.hanger), 'turnable')).toBe(false);
  });

  it('takes the 50 g and 100 g masses its shelf hands out first (the lever’s, the whirl’s: one item each); they serve the stand and add up', async () => {
    const { game } = await assembled({ spring: 'spring50' });
    expect(session(game).parameters.mass).toBe(0.05); // the hanger alone
    for (const [own, first] of [
      [PIECES.m50, `${LAB}/lever-mass-left-1`],
      [PIECES.m100a, `${LAB}/whirl-mass-1`],
    ] as const) {
      // One slot per item on B4: the stand's own mass and the other stations' share it.
      const slot = game.stock.slotOf(first);
      expect(game.stock.slotOf(at(own))?.key).toBe(slot?.key);
      expect(slot?.pieces.find((p) => game.stock.isStored(p.entityId))?.entityId).toBe(first);
      takeFromShelf(game, first);
      frames(game, 0.5);
      walk(game, FROM_CABINETS);
      expect(game.interaction.heldId).toBe(first);
      expect(act(game, STAND, 'attach'), first).toBe(true);
      frames(game, 0.1);
      expect(game.entityStates.get(first, 'mount')).toMatch(/spring-hanger\/slot-\d$/);
      expect(game.entityStates.get(first, SERVES_KEY)).toBe(STAND);
      expect(game.entityStates.get(first, 'drawn')).toBe(false); // drawn as itself on this hanger
    }
    // 50 g hanger + 50 g + 100 g: 0.2 kg, a setting — and what the stand draws hanging.
    expect(session(game).parameters.mass).toBe(0.2);
    expect(view(game).runBlock).toBeNull();
    expect(view(game).held).toBeCloseTo(stretch(0.2, 50), 12);
  });

  it('a reading needs its instrument: the rule reads the extension at rest; the motion sensor the graphs', async () => {
    const { game } = await assembled();
    let offered = view(game).offered!;
    expect([...offered.results]).toEqual(['load', 'length', 'extension', 'stiffness']);
    expect([...offered.graphs]).toEqual([]);
    expect(fit(game, 'sensor')).toBe(true);
    offered = view(game).offered!;
    expect([...offered.graphs]).toEqual(['force-extension', 'extension-time', 'displacement-time']);
    // The rule taken off: nothing read on it.
    expect(act(game, at(PIECES.rule), 'detach')).toBe(true);
    expect([...view(game).offered!.results]).toEqual(['load']);
    expect(view(game).hung?.rule).toBeNull();
  });

  it("turns the rule to the edge it is read on: d through the model's presets, round past the last", async () => {
    const { game } = await assembled();
    expect(session(game).parameters.resolution).toBe(0.001);
    expect(act(game, at(PIECES.rule), 'turn-up')).toBe(true);
    expect(session(game).parameters.resolution).toBe(0.005);
    expect(act(game, at(PIECES.rule), 'turn-up')).toBe(true);
    expect(act(game, at(PIECES.rule), 'turn-up')).toBe(true);
    expect(session(game).parameters.resolution).toBe(0.001);
    expect(game.entityStates.get(STAND, 'param.resolution')).toBe(0.001);
  });
});

describe("Hooke's law by hand: the run", () => {
  it('RUN is letting go of the hanger drawn down to y₀: it swings about rest, then rests at k·Δl = m·g', async () => {
    const { game, notices } = await assembled({ masses: HALF_KG });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(session(game).parameters.mass).toBe(0.5);
    const dl = stretch(0.5, 20);
    expect(view(game).held).toBeCloseTo(dl, 12); // hangs at rest until drawn
    expect(draw(game, 0.093)).toBe(true);
    expect(session(game).parameters.offset).toBe(0.1); // the nearest of the model's starts
    expect(view(game).held).toBeCloseTo(dl + 0.1, 12); // drawn down there by the hand
    frames(game, H);
    close(entity(game, 'hanger').pose.position, [
      HOOK[0],
      HOOK[1] - L0 - dl - 0.1 - 0.055,
      HOOK[2],
    ]);
    const { driven } = game.physics.stats();
    letGo(game);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toEqual({
      mass: 0.5,
      stiffness: 20,
      resolution: 0.001,
      offset: 0.1,
      damping: 0.1,
      gravity: 9.81,
      naturalLength: 0.2,
      // Phase N8d: the rule as it should be (its zero slid to the mark, clipped the right way).
      ruleZero: 0,
      ruleSense: 1,
    });
    expect(run.flags).toEqual([]);
    expect(notices).toEqual([]);
    expect(springExtension(session(game))).toBeCloseTo(dl + 0.1, 12); // held at y₀, then let go
    const drawn: number[] = [];
    for (let i = 0; i < 60 * 60 && session(game).state === 'running'; i++) {
      game.update(H);
      const x = springExtension(session(game));
      expect(x).toBe(run.value('extension')); // the drawn spring is the model's
      // One source: the hanger is where the run's extension puts it.
      expect(entity(game, 'hanger').pose.position[1]).toBeCloseTo(HOOK[1] - L0 - x - 0.055, 9);
      drawn.push(x);
    }
    expect(session(game).state).toBe('completed');
    expect(game.physics.stats().driven).toBe(driven); // Rapier never moved the hanger
    // Up past rest from y₀ below it, then back down past rest: a swing, not a slide.
    expect(drawn[0]).toBeLessThan(dl + 0.1);
    const highest = drawn.indexOf(Math.min(...drawn));
    expect(drawn[highest]).toBeLessThan(dl - 0.05);
    expect(Math.max(...drawn.slice(highest))).toBeGreaterThan(dl + 0.02);
    expect(completed).toHaveLength(1);
    const results = completed[0]!.results;
    expect(results.load).toBeCloseTo(0.5 * 9.81, 12);
    expect(Math.abs(results.extension! - dl)).toBeLessThanOrEqual(1e-3 * dl); // at rest
    expect(results.length).toBeCloseTo(0.2 + results.extension!, 12);
    expect(results.stiffness).toBeCloseTo(20, 1);
    expect(springExtension(session(game))).toBe(results.extension); // it rests there until RESET
    expect(game.state.progression.completedExperiments).toEqual(['hookes-law']);
    expect(session(game).history).toHaveLength(1);

    // The rule, zeroed at the natural length, reads Δl at rest to its d; the value stays exact.
    const [ruler] = readings(view(game).definition, run);
    expect(ruler).toMatchObject({
      result: 'extension',
      resolution: 0.001,
      simulated: results.extension,
      text: (Math.round(results.extension! / 0.001) * 0.001).toFixed(3),
      uncertainty: 0.001 / Math.sqrt(12),
      bound: 0.0005,
    });
  });

  it('runs the same at 30 and 144 frames per second: the model keeps its own fixed step', async () => {
    const results = [];
    for (const fps of [30, 144]) {
      const { game } = await assembled({ masses: HALF_KG });
      release(game, 0.1);
      runUntilDone(game, 1 / fps);
      const record = session(game).history.at(-1)!;
      results.push({ results: record.results, samples: [...record.sampleValues[1]!] });
      game.dispose();
    }
    expect(results[0]?.results).toBeDefined();
    expect(results[0]).toEqual(results[1]); // results and every recorded displacement
  });

  it('E on the hanger catches it (STOP, frozen mid-swing); steadied, it hangs at rest again (RESET)', async () => {
    const { game } = await assembled({ masses: HALF_KG });
    release(game, 0.1);
    frames(game, 0.4); // swinging
    expect(act(game, at(PIECES.hanger), 'catch')).toBe(true);
    expect(session(game).state).toBe('stopped');
    const x = springExtension(session(game));
    expect(x).toBeGreaterThan(0);
    frames(game, 1);
    expect(springExtension(session(game))).toBe(x); // frozen mid-swing
    expect(session(game).history.at(-1)?.status).toBe('stopped');
    expect(act(game, at(PIECES.hanger), 'steady')).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(springExtension(session(game))).toBe(0); // no run …
    expect(view(game).held).toBeCloseTo(stretch(0.5, 20), 12); // … hanging at rest
    expect(session(game).parameters.offset).toBe(0); // not drawn down: y₀ = 0
    expect(game.state.progression.completedExperiments).toEqual([]); // stopped is not completed
  });

  it('a mass hung on or taken off after a finished run moves the hanger to the new rest at once; the run stays recorded', async () => {
    const { game } = await assembled();
    release(game, 0.02); // the hanger alone, 50 g
    runUntilDone(game);
    expect(session(game).state).toBe('completed');
    const kept = { ...session(game).history.at(-1)!.results };
    const hangsAt = (m: number) => {
      const rest = stretch(m, 20);
      expect(view(game).held).toBeCloseTo(rest, 12);
      const y = HOOK[1] - L0 - rest - 0.055;
      close(entity(game, 'hanger').pose.position, [HOOK[0], y, HOOK[2]]);
    };
    expect(fit(game, 'm50')).toBe(true); // 100 g: 0.049 m, not the run's 0.025 m
    hangsAt(0.1);
    expect(session(game).run).toBeNull(); // what draws the spring: the rest, not the run's end
    release(game, 0.02);
    runUntilDone(game);
    expect(act(game, at(PIECES.m50), 'detach')).toBe(true);
    frames(game, 0.1);
    hangsAt(0.05);
    expect(session(game).history).toHaveLength(2);
    expect(session(game).history[0]?.results).toEqual(kept);
    expect(session(game).history[1]?.inputs.mass).toBe(0.1);
  });

  it('let go at once it is a static measurement; another spring, the same load: the stiffer stretches less', async () => {
    const { game } = await assembled({ masses: ['m50', 'm200'] });
    release(game, 0); // held at rest
    expect(session(game).run?.inputs.offset).toBe(0);
    runUntilDone(game);
    expect(act(game, at(PIECES.hanger), 'steady')).toBe(true);
    // The spring changed by hand: everything off it, the 50 N/m spring on, everything back.
    for (const piece of ['m200', 'm50', 'vane01', 'hanger', 'spring20'] as const) {
      expect(act(game, at(PIECES[piece]), 'detach'), piece).toBe(true);
      putDown(game);
    }
    for (const piece of ['spring50', 'hanger', 'vane01', 'm50', 'm200'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    expect(session(game).parameters.stiffness).toBe(50);
    release(game, 0);
    runUntilDone(game);
    const [a, b] = session(game).history;
    expect(a?.inputs.stiffness).toBe(20);
    expect(b?.inputs.stiffness).toBe(50);
    expect(b!.results!.extension! / a!.results!.extension!).toBeCloseTo(20 / 50, 6);
    expect(b?.results?.load).toBe(a!.results!.load!); // the same load
    expect(game.state.progression.completedExperiments).toEqual(['hookes-law']); // once
  });

  it('the rule off its zero: the run goes, says so and is flagged (D5); it ran as it stood', async () => {
    const off = await assembled({ masses: HALF_KG, zeroed: false });
    expect(view(off.game).notices).toEqual([RULE_NOTICE]);
    expect(view(off.game).runBlock).toBeNull(); // never a gate for RUN
    release(off.game, 0.05);
    expect(session(off.game).state).toBe('running');
    expect(off.notices).toEqual([RULE_NOTICE]);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['zero']);
    const csv = runCsv(flagged);
    expect(csv).toContain('# Flags: zero (adjustments off when it ran;');
    expect(csv).toContain('# Flag zero: The rule is not zeroed at the unloaded pointer');
    off.game.dispose();
    // Zeroed (within 2 mm of it): no notice, no flag — and the very same results.
    const on = await assembled({ masses: HALF_KG, zeroed: false });
    expect(slideRule(on.game, 0.0015)).toBe(true);
    expect(view(on.game).notices).toEqual([]);
    expect(view(on.game).checklist[2]?.done).toBe(true); // "zero the rule"
    release(on.game, 0.05);
    runUntilDone(on.game);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    expect(runCsv(clean)).toContain('# Flags: none');
    // Phase N8d: the flagged run's rule had its 0 3 cm above the mark, the clean one's 1.5 mm: the
    // rule's readings differ by exactly the difference of the two (0.03 − 0.0015 = 0.0285 m); the
    // weight and the spring are the same; each from its own run, never adjusted.
    expect(flagged.inputs.ruleZero).toBeCloseTo(0.03, 12);
    expect(clean.inputs.ruleZero).toBeCloseTo(0.0015, 12);
    expect(flagged.results!.extension! - clean.results!.extension!).toBeCloseTo(0.0285, 9);
    expect(flagged.results!.length! - clean.results!.length!).toBeCloseTo(0.0285, 9);
    expect(flagged.results!.load).toBe(clean.results!.load);
    const kRead = (r: typeof flagged) => r.results!.load! / r.results!.extension!;
    expect(flagged.results!.stiffness).toBeCloseTo(kRead(flagged), 9);
    expect(flagged.results!.stiffness!).toBeLessThan(clean.results!.stiffness!);
  });

  it('a rule clipped on end for end: it sits half a turn round, reads Δl backwards and k negative', async () => {
    const { game, blocked, notices } = await lab();
    for (const piece of ['spring20', 'hanger'] as const) expect(fit(game, piece), piece).toBe(true);
    expect(fit(game, 'rule', 1)).toBe(false); // lying across the board it does not go in
    expect(blocked.at(-1)).toBe(
      'Turned across, the Rule, 0.7 m does not go in: turn it a quarter turn (mouse wheel).',
    );
    expect(fit(game, 'rule', 2)).toBe(true);
    expect(game.stations.fitState(at(PIECES.rule))?.mistake).toBe('turned');
    expect(view(game).hung?.ruleQuarter).toBe(2); // drawn upside down
    for (const piece of ['vane01', 'm50', 'm200', 'm100a', 'm100b'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    expect(slideRule(game, 0)).toBe(true);
    placePlayer(game, AT_STAND);
    expect(view(game).notices).toEqual(['The Rule, 0.7 m is fitted the wrong way round.']);
    release(game, 0); // held at rest: a static reading
    runUntilDone(game);
    expect(notices).toContain('The Rule, 0.7 m is fitted the wrong way round.');
    const run = session(game).history.at(-1)!;
    // m = 0.5 kg on 20 N/m: Δl = 0.5·9.81/20 = 0.24525 m; the rule reads −0.24525 m and
    // k_read = 4.905 N / (−0.24525 m) = −20 N/m; L_read = 0.2 − 0.24525 = −0.04525 m.
    expect(run.inputs.ruleSense).toBe(-1);
    expect(run.results?.extension).toBeCloseTo(-0.24525, 6);
    expect(run.results?.length).toBeCloseTo(-0.04525, 6);
    expect(run.results?.stiffness).toBeCloseTo(-20, 3);
    expect(run.results?.load).toBeCloseTo(4.905, 12);
    expect(run.flags).toEqual(['rule:turned']);
    expect(runCsv(run)).toContain('# Flag rule:turned: the rule was fitted the wrong way round');
    // The theory is the spring's, not what the rule read: Δl = +0.24525 m, k = 20 N/m.
    expect(run.theory()?.extension).toBeCloseTo(0.24525, 12);
    expect(run.theory()?.stiffness).toBe(20);
  });

  it('refuses a load that could pass the elastic limit, with the reason', async () => {
    const { game, blocked } = await assembled({ masses: [...HALF_KG, 'm500'] });
    expect(fit(game, 'kg1a')).toBe(true); // 2 kg on 20 N/m: at rest already 0.98 m
    const beyond =
      'This load is beyond the elastic limit of the spring: let go, the mass could stretch it to 1.08 m (0.98 m at rest), more than the 0.60 m it can take. Lower m or y₀, or use a stiffer spring.';
    release(game, 0.1);
    expect(session(game).run).toBeNull();
    expect(blocked.at(-1)).toBe(beyond);
    expect(act(game, at(PIECES.kg1a), 'detach')).toBe(true); // 1 kg: rests at 0.49 m
    putDown(game);
    release(game, 0.2); // y₀ = 0.2 m: it could reach 0.69 m
    expect(blocked.at(-1)).toContain('could stretch it to 0.69 m (0.49 m at rest)');
    expect(session(game).run).toBeNull();
    release(game, 0.1);
    expect(session(game).state).toBe('running');
  });

  it('keeps its assembly in the save: Continue brings the pieces back fitted, k, m and ζ with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ spring: 'spring50', masses: ['m50', 'm200'] }, storage);
    expect(session(game).parameters).toMatchObject({ mass: 0.3, stiffness: 50, damping: 0.1 });
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ mass: 0.3, stiffness: 50, damping: 0.1 });
    expect(view(again).hung).toEqual({ spring: true, hanger: true, rule: 0, ruleQuarter: 0 });
    expect(view(again).runBlock).toBeNull();
    expect(view(again).held).toBeCloseTo(stretch(0.3, 50), 12);
  });

  it('keeps its checklist through Continue: the steps done are read from the assembly, not from saved flags', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ masses: HALF_KG }, storage);
    // Board, assemble (the vane), zero the rule, let go, read, steady.
    const ticks = [false, true, true, false, false, false];
    expect(view(game).checklist.map((s) => s.done)).toEqual(ticks);
    // Flags that disagree with the stand: the fitted vane's says undone, the absent sensor's done.
    game.entityStates.set(STAND, 'setup.vane', false);
    game.entityStates.set(STAND, 'setup.sensor', true);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    const v = view(again);
    expect(Object.fromEntries(v.setup.map(({ step, done }) => [step.id, done]))).toEqual({
      spring: true,
      rule: true,
      zero: true,
      hanger: true,
      masses: true,
      vane: true,
      sensor: false,
    });
    expect(again.entityStates.get(STAND, 'setup.vane')).toBe(true);
    expect(again.entityStates.get(STAND, 'setup.sensor')).toBe(false);
    expect(v.checklist.map((s) => s.done)).toEqual(ticks);
    expect(v.runBlock).toBeNull();
    // Reading the board is no state of the stand (never in a save), but the assembly and the
    // zeroing after it are done: the objective is letting go of the hanger, not the board.
    expect(v.next).toBe(3);
    expect(act(again, at('spring-instructions'), 'inspect')).toBe(true);
    expect(view(again).next).toBe(3);
  });

  it('the board never read: the step shown follows the work, and Continue shows it all done', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ masses: HALF_KG }, storage);
    expect(view(game).next).toBe(3); // let go
    release(game, 0.05);
    expect(view(game).next).toBe(3);
    runUntilDone(game);
    expect(view(game).next).toBe(4); // read the results
    expect(view(game).checklist[0]?.done).toBe(false);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(view(again).next).toBe(view(again).checklist.length);
    release(again, 0.05); // run once more: its own steps again
    expect(view(again).next).toBe(3);
    runUntilDone(again);
    expect(view(again).next).toBe(4);
    // Its results never read and the run discarded: they are no step any more.
    expect(act(again, at(PIECES.hanger), 'steady')).toBe(true);
    expect(view(again).next).toBe(view(again).checklist.length);
    release(again, 0.05); // a third run, moving: its results are not to be read yet
    expect(view(again).next).toBe(3);
    runUntilDone(again);
    expect(view(again).next).toBe(4);
    // Reset station: from the start, also after a Continue.
    expect(again.stations.resetStation(STAND)).toBe(true);
    expect(view(again).next).toBe(0);
    expect(again.save()?.ok).toBe(true);
    await flush();
    again.dispose();
    const { game: third } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await third.continueGame()).ok).toBe(true);
    frames(third, 0.5);
    expect(view(third).next).toBe(0);
  });

  it('the active station where its desk stood and beside it is the spring stand, its pieces fitted', async () => {
    const { game } = await assembled();
    placePlayer(game, [28.65, 0, -9.6]); // where its desk stood
    expect(game.stations.activeStation()?.id).toBe(STAND);
    placePlayer(game, [27.6, 0, -10.6]); // beside the stand, before its board
    expect(game.stations.activeStation()?.id).toBe(STAND);
    // Where the desk's board stand was, the pendulum's own board is nearer now that the desk is gone.
    placePlayer(game, [27.75, 0, -9.6]);
    expect(game.stations.activeStation()?.id).toBe(`${CORNER}/pendulum`);
  });
});
