import { beforeAll, describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { bootTestGame, placePlayer } from '../../game/testing';
import type { RoomDefinition } from '../../world/definitions';
import { TaskDefinitionSchema, taskObjectEntity } from '../task/task';
import { guideFor, guideTask, guideTaskId, stationOf } from './guide';
import { AT_WORK_KEY } from '../experiment/workPositions';
import { OUT_KEY } from './stock';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The wall screen's experiments and their generated guides, from the shipped content (the lab
// pack loaded by a new game): by topic, each with its station; a desk station's guide (the
// pendulum), a by-hand one's (the dilution: its pieces, setup steps and run), a piece kept on a
// shelf taken as a step; every guide among the tasks, unlisted, valid and in both languages.

let game: Game;
const changed: GameEvents['WallScreenChanged'][] = [];
const roomOf = (id: string) => game.content.rooms.get(id);
const texts = () => game.wallScreen['deps'].texts;

describe('the wall screen', () => {
  beforeAll(async () => {
    ({ game } = await bootTestGame({ content: oldPhysicsHall() }));
    await game.newGame('researcher-male');
    game.events.subscribe('WallScreenChanged', (e) => changed.push(e));
  }, 60_000);

  it('lists the Physics hall’s experiments by topic, each where its station stands', () => {
    const topics = game.wallScreen.topics('physics-lab');
    expect(topics.length).toBeGreaterThan(3);
    for (const { topic, guides } of topics) {
      expect(topic.subject).toBe('physics');
      for (const g of guides) {
        expect(topic.experiments).toContain(g.definition.id);
        expect(g.station.params.experimentId).toBe(g.definition.id);
        expect(['physics-lab', 'pendulum-bay', 'waves-optics']).toContain(g.room.id);
      }
    }
    const ids = new Set(topics.flatMap((t) => t.guides.map((g) => g.definition.id)));
    expect(ids.has('pendulum')).toBe(true);
    expect(ids.has('ohms-law')).toBe(true);
  });

  it('shows a desk station’s equipment and its procedure, and guides to it', () => {
    // The galvanic cell in the Chemistry Lab (the Physics hall's desks are by hand since N3–N4).
    const guide = game.wallScreen.guideOf('chemistry-lab', 'galvanic-cell')!;
    expect(guide.byHand).toBe(false);
    expect(guide.equipment.map((e) => e.item?.id)).toEqual(guide.definition.requiredEquipment);
    expect(guide.equipment.every((e) => e.shelf === null)).toBe(true);
    expect(guide.steps.filter((s) => s.kind === 'procedure')).toHaveLength(
      guide.definition.procedure.length,
    );
    const task = guideTask(guide, texts());
    expect(task.steps[0]).toMatchObject({
      id: 'desk',
      objects: [guide.station.id],
      done: { kind: 'completed', station: guide.station.id },
    });
    expect(task.listed).toBe(false);
  });

  it('lists the pendulum by hand: its pieces with the shelves they are kept on, each taken', () => {
    const guide = game.wallScreen.guideOf('physics-lab', 'pendulum')!;
    expect(guide.byHand).toBe(true);
    const shelves: Record<string, string | null> = Object.fromEntries(
      guide.equipment.map((e) => [e.piece?.id ?? '', e.shelf] as const),
    );
    expect(shelves).toEqual({
      'boss-clamp': 'B2',
      chuck: 'B2',
      string: 'B3',
      bob: 'C4',
      protractor: 'A2',
      'light-gate': 'B1',
      timer: 'A1',
      'rotary-sensor': 'A3',
    });
    // The frame is the station itself: no equipment line of its own, nothing to take.
    expect(guide.equipment.every((e) => e.count === 1)).toBe(true);
    const takes = guide.steps.filter((s) => s.kind === 'take');
    expect(takes.map((s) => s.id)).toEqual(Object.keys(shelves).map((id) => `take.${id}`));
    // Its cabinets stand in the hall, another room of its lab than its station's: the step names
    // the cabinet there (`<room>/<placement>`, led to and outlined) and the piece (outlined once
    // taken), and is ticked when the piece leaves its shelf.
    for (const take of takes) {
      const piece = take.id.slice('take.'.length);
      const letter = (shelves[piece] ?? '').charAt(0).toLowerCase();
      expect(take.done).toEqual({ kind: 'state', key: OUT_KEY, value: true });
      expect(take.objects.slice(0, 2)).toEqual([
        `physics-lab/cabinet-${letter}`,
        `pendulum-${piece}`,
      ]);
      // Interchangeable (Phase N3): any piece of its item on that shelf ticks it too, whichever
      // station it was placed for (the light gates, the timers, the rotary sensors).
      const shared = ['light-gate', 'timer', 'rotary-sensor'].includes(piece);
      expect(take.objects.length > 2, piece).toBe(shared);
    }
  });

  it('lists free fall, measuring speed and the projectile by hand, with their shelves (Phase N3)', () => {
    const lines = (id: string) => {
      const guide = game.wallScreen.guideOf('physics-lab', id)!;
      expect(guide.byHand, id).toBe(true);
      return Object.fromEntries(
        guide.equipment.map((e) => [e.piece?.id ?? '', [e.shelf, e.count]] as const),
      );
    };
    expect(lines('free-fall')).toEqual({
      magnet: ['C4', 1],
      ball: ['C4', 1],
      'light-gate': ['B1', 1],
      timer: ['A1', 1],
      'motion-sensor': ['A3', 1],
    });
    expect(lines('measuring-speed')).toEqual({
      rail: ['S3', 1], // Phase N7b: the rail itself, kept on the deep shelves
      block: ['C2', 3],
      magnet: ['C2', 1],
      ball: ['C2', 1],
      'gate-a': ['B1', 1],
      'gate-b': ['B1', 1],
      timer: ['A1', 1],
      'motion-sensor': ['A3', 1],
    });
    // The launcher is the station itself (carried anywhere, D2): its tape and camera are taken.
    expect(lines('projectile-motion')).toEqual({
      launcher: ['S2', 1], // Phase N7b: the launcher itself, kept on the deep shelves
      tape: ['A1', 1],
      camera: ['B1', 1],
    });
    const tower = game.wallScreen.guideOf('physics-lab', 'free-fall')!;
    const take = tower.steps.find((s) => s.id === 'take.magnet')!;
    expect(take.objects).toEqual(['physics-lab/cabinet-c', 'tower-magnet']);
    expect(tower.steps.map((s) => s.kind)).toContain('run');
  });

  it('lists the magnetic force, induction and the AC generator by hand, with their shelves (Phase N4)', () => {
    const lines = (id: string) => {
      const guide = game.wallScreen.guideOf('physics-lab', id)!;
      expect(guide.byHand, id).toBe(true);
      return Object.fromEntries(
        guide.equipment.map((e) => [e.piece?.id ?? '', [e.shelf, e.count]] as const),
      );
    };
    expect(lines('magnetic-force')).toEqual({
      stand: ['I1', 1], // Phase N7b: the current balance itself, kept in cabinet I
      balance: ['H4', 2],
      turntable: ['H4', 1],
      magnet: ['H4', 1],
      loop: ['H4', 3],
      supply: ['H4', 1],
      ammeter: ['D4', 1],
    });
    expect(lines('induction')).toEqual({
      track: ['I2', 1], // Phase N7b: the induction coil itself, kept in cabinet I
      foot: ['C1', 1],
      coil: ['H3', 3],
      launcher: ['H3', 1],
      carriage: ['H3', 1],
      magnet: ['H3', 1],
      sensor: ['H3', 1],
      logger: ['H3', 1],
    });
    expect(lines('ac-generator')).toEqual({
      base: ['S1', 1], // Phase N7b: the generator itself, kept on the deep shelves
      magnets: ['D4', 3],
      coil: ['D4', 1],
      motor: ['H3', 1],
      sensor: ['H3', 1],
      logger: ['H3', 1],
    });
    const generator = game.wallScreen.guideOf('physics-lab', 'ac-generator')!;
    const take = generator.steps.find((s) => s.id === 'take.magnets')!;
    expect(take.objects[0]).toBe('cabinet-d'); // the hall is its own room
    expect(generator.steps.map((s) => s.kind)).toContain('run');
  });

  it('lists the air track by hand: its pieces with the shelves they are kept on, each taken', () => {
    const guide = game.wallScreen.guideOf('physics-lab', 'newtons-second-law')!;
    expect(guide.byHand).toBe(true);
    const lines = Object.fromEntries(
      guide.equipment.map((e) => [e.piece?.id ?? '', [e.shelf, e.count]] as const),
    );
    expect(lines).toEqual({
      track: ['L1', 1], // Phase N7a: the track itself, kept on the long rack
      foot: ['C1', 1],
      blower: ['C1', 1],
      hose: ['C1', 1],
      glider: ['C1', 1],
      'glider-mass': ['C1', 2],
      pulley: ['B3', 1],
      string: ['B3', 1],
      hanger: ['B4', 1],
      rider: ['B4', 3],
      'gate-a': ['B1', 1],
      'gate-b': ['B1', 1],
      timer: ['A1', 1],
      'motion-sensor': ['A3', 1],
    });
    // The track is the station itself, taken from the long rack first (Phase N7a: `take.base`).
    const takes = guide.steps.filter((s) => s.kind === 'take');
    expect(takes.map((s) => s.id)).toEqual([
      'take.base',
      ...Object.keys(lines)
        .filter((id) => id !== 'track')
        .map((id) => `take.${id}`),
    ]);
    // Its cabinets stand in its own room, the hall: the step names the cabinet (led to and
    // outlined) and the pieces kept there, and is ticked when one leaves its shelf.
    for (const take of takes.slice(1)) {
      const [shelf] = lines[take.id.slice('take.'.length)] ?? [];
      expect(take.done).toEqual({ kind: 'state', key: OUT_KEY, value: true });
      expect(take.objects[0]).toBe(`cabinet-${String(shelf).charAt(0).toLowerCase()}`);
      expect(take.objects[1]?.startsWith('newton-'), take.id).toBe(true); // its own piece first
    }
  });

  // Phase N3: the inclined plane (in the tall-rig corner), the energy track and the collision air
  // track, by hand: their pieces with the shelves they are kept on, the apparatus no line of its own.
  it.each([
    [
      'physics-lab',
      'inclined-plane',
      {
        ramp: ['M1', 1], // Phase N7b: the ramp itself, kept on the second long rack
        support: ['C2', 1],
        foot: ['C2', 1],
        strip: ['C2', 4],
        stop: ['C2', 1],
        block: ['C2', 1],
        plate: ['B4', 3],
        logger: ['A3', 1],
        'motion-sensor': ['A3', 1],
      },
    ],
    [
      'physics-lab',
      'mechanical-energy',
      {
        track: ['L3', 1], // Phase N7b: the track itself, kept on the long rack
        cart: ['C3', 1],
        bar: ['C3', 3],
        sail: ['C3', 3],
        'gate-a': ['B1', 1],
        'gate-b': ['B1', 1],
        timer: ['A1', 1],
        'motion-sensor': ['A3', 1],
      },
    ],
    [
      'physics-lab',
      'collisions',
      {
        track: ['L2', 1], // Phase N7b: the track itself, kept on the long rack
        foot: ['C1', 1],
        launcher: ['C1', 1],
        'glider-a': ['C1', 1],
        'glider-mass': ['C1', 3],
        'glider-b': ['C1', 1],
        bumper: ['C2', 4],
        'gate-1': ['B1', 1],
        'gate-2': ['B1', 1],
        timer: ['A1', 1],
        'motion-sensor': ['A3', 1],
      },
    ],
  ] as const)(
    'lists %s/%s by hand: its pieces with their shelves, each taken',
    (scene, id, want) => {
      const guide = game.wallScreen.guideOf(scene, id)!;
      expect(guide.byHand).toBe(true);
      const lines = Object.fromEntries(
        guide.equipment.map((e) => [e.piece?.id ?? '', [e.shelf, e.count]] as const),
      );
      expect(lines).toEqual(want);
      const takes = guide.steps.filter((s) => s.kind === 'take');
      // A track kept on the long rack is the station itself, taken first (`take.base`, Phase N7).
      expect(takes.map((s) => s.id)).toEqual(
        Object.keys(want).map((p) => (['track', 'ramp'].includes(p) ? 'take.base' : `take.${p}`)),
      );
    },
  );

  it('lists Ohm’s law by hand: its pieces with their shelves, the mat and the baseboard in cabinets', () => {
    const guide = game.wallScreen.guideOf('physics-lab', 'ohms-law')!;
    expect(guide.byHand).toBe(true);
    const lines = Object.fromEntries(
      guide.equipment.map((e) => [e.piece?.id ?? '', [e.shelf, e.count]] as const),
    );
    expect(lines).toEqual({
      position: ['E4', 1], // Phase N7a: the work mat itself, rolled up in cabinet E
      board: ['H2', 1], // Phase N7a: on its edge in cabinet H (it waited on the bench before)
      supply: ['D1', 1],
      leads: ['D3', 1],
      resistor: ['D4', 8],
      switch: ['D4', 1],
      ammeter: ['D4', 1],
      voltmeter: ['D4', 1],
    });
    // The mat first (`take.base`), then each piece from its shelf.
    const takes = guide.steps.filter((s) => s.kind === 'take');
    expect(takes.map((s) => s.id)).toEqual([
      'take.base',
      ...['board', 'supply', 'leads', 'resistor', 'switch', 'ammeter', 'voltmeter'].map(
        (id) => `take.${id}`,
      ),
    ]);
    for (const take of takes.slice(1)) {
      const [shelf] = lines[take.id.slice('take.'.length)] ?? [];
      expect(take.objects[0]).toBe(`cabinet-${String(shelf).charAt(0).toLowerCase()}`);
      // Its own first; the same items of electrical power, the cell EMF and the current balance
      // share D4's slots (Phase N4: interchangeable parts), so any of them taken ticks the step.
      expect(take.objects[1]?.startsWith('ohm-')).toBe(true);
    }
    expect(takes.find((s) => s.id === 'take.resistor')?.objects).toHaveLength(9); // D, 8 resistors
    expect(guide.steps.find((s) => s.kind === 'setup')?.id).toBe('setup.board');
  });

  it('lists electrical power, the cell EMF and the capacitor by hand with their shelves', () => {
    const shelves = (id: string) =>
      Object.fromEntries(
        game.wallScreen
          .guideOf('physics-lab', id)!
          .equipment.map((e) => [e.piece?.id ?? '', e.shelf] as const),
      );
    // Phase N7b: each work mat is rolled up in cabinet I (I4) and its baseboard on edge in E2.
    expect(shelves('electrical-power')).toEqual({
      position: 'I4',
      board: 'E2',
      supply: 'D1',
      leads: 'D3',
      resistor: 'D2',
      switch: 'D4',
      ammeter: 'D4',
      voltmeter: 'D4',
    });
    expect(shelves('cell-emf')).toMatchObject({
      position: 'I4',
      board: 'E2',
      cell: 'H2',
      rheostat: 'H2',
      leads: 'D3',
    });
    expect(shelves('capacitor')).toMatchObject({
      position: 'I4',
      board: 'E2',
      supply: 'D1',
      resistor: 'H1',
      capacitor: 'H1',
      logger: 'H3',
      stopwatch: 'A1',
    });
    for (const id of ['electrical-power', 'cell-emf', 'capacitor']) {
      expect(game.wallScreen.guideOf('physics-lab', id)!.byHand, id).toBe(true);
    }
  });

  it('builds a by-hand experiment’s guide from its pieces and setup steps', () => {
    const lab = game.content.scenes
      .all()
      .find((s) => s.kind === 'world' && s.rooms.includes('chemistry-lab'))!;
    const guide = game.wallScreen.guideOf(lab.id, 'dilution')!;
    expect(guide.byHand).toBe(true);
    const workspace = guide.definition.workspace!;
    const before = workspace.setup.filter((s) => s.phase === 'before-run');
    expect(guide.steps.filter((s) => s.kind === 'setup').map((s) => s.id)).toEqual(
      before.map((s) => `setup.${s.id}`),
    );
    expect(guide.steps.some((s) => s.kind === 'run')).toBe(true);
    for (const e of guide.equipment) {
      expect(e.count).toBeGreaterThan(0);
      expect(e.piece).not.toBeNull();
    }
  });

  it('makes a piece kept on a shelf a step: taken out of the stock, its cabinet led to', () => {
    const lab = roomOf('chemistry-lab');
    const at = stationOf([lab], 'dilution')!;
    const definition = game.content.experiments.get('dilution');
    const piece = definition.workspace!.pieces.find((p) =>
      lab.placements.some((q) => q.params.station === at.placement.id && q.params.piece === p.id),
    )!;
    const room: RoomDefinition = {
      ...lab,
      placements: [
        ...lab.placements.map((p) =>
          p.params.station === at.placement.id && p.params.piece === piece.id
            ? { ...p, params: { ...p.params, shelf: 'B2' } }
            : p,
        ),
        {
          id: 'cabinet-b',
          item: 'phys-glass-cabinet',
          position: [0, 0, 0],
          rotationY: 0,
          params: { cabinet: 'B' },
        },
      ],
    };
    const guide = guideFor(
      definition,
      room,
      at.placement,
      (id) => game.content.items.tryGet(id),
      texts(),
    );
    const take = guide.steps.find((s) => s.id === `take.${piece.id}`)!;
    expect(take.done).toEqual({ kind: 'state', key: OUT_KEY, value: true });
    expect(take.objects[0]).toBe('cabinet-b');
    expect(take.instruction).toContain('B2');
    expect(take.vi?.instruction).toContain('B2');
    expect(guide.equipment.find((e) => e.piece?.id === piece.id)?.shelf).toBe('B2');
  });

  it('leads the inclined plane from the first take to the result: angle on the knob, release, read, repeat, compare', () => {
    const definition = game.content.experiments.get('inclined-plane');
    const at = stationOf(game.content.rooms.all(), 'inclined-plane')!;
    const guide = guideFor(
      definition,
      at.room,
      at.placement,
      (id) => game.content.items.tryGet(id),
      texts(),
      game.content.rooms.all(),
    );
    const ids = guide.steps.map((s) => s.id);
    const index = (id: string) => ids.indexOf(id);
    // Every piece is taken, then set in its slot, before it is fitted.
    expect(ids[0]).toBe('take.base');
    for (const piece of ['support', 'strip', 'stop', 'block']) {
      expect(index(`take.${piece}`), piece).toBeGreaterThan(-1);
      expect(index(`place.${piece}`), piece).toBeGreaterThan(index(`take.${piece}`));
      expect(index(`setup.${piece}`), piece).toBeGreaterThan(index(`place.${piece}`));
    }
    // Then: the angle on the knob, the start checked, the run, and the notes to the end.
    const order = [
      'setup.block',
      'note.angle',
      'note.start',
      'run',
      'note.release',
      'results',
      'note.sensors',
      'note.record',
      'note.repeat',
      'note.compare',
    ].map(index);
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(ids.at(-1)).toBe('note.compare');
    // Nothing is blank, in either language, and the guide names the knob and the theory.
    for (const step of guide.steps) {
      expect(step.instruction.trim().length, step.id).toBeGreaterThan(10);
      expect(step.vi?.instruction?.trim().length ?? 0, step.id).toBeGreaterThan(10);
    }
    const angle = guide.steps.find((s) => s.id === 'note.angle')!;
    expect(angle.instruction).toContain('knob');
    expect(angle.vi?.instruction).toContain('núm');
    expect(guide.steps.at(-1)?.instruction).toContain('g(sin θ − μk·cos θ)');
  });

  // The hall's ring benches whose places N7 emptied (their apparatus is kept in a store).
  const HALL_RING = [
    'lever-bench',
    'newton-bench',
    'ohm-bench',
    'collision-bench',
    'energy-bench',
    'whirl-bench',
    'generator-bench',
    'pressure-bench',
    'speed-bench',
    'buoyancy-bench',
    'forces-bench',
    'balance-bench',
    'induction-bench',
    'decay-bench',
    'calorimeter-bench',
    'ice-bench',
    'boyle-bench',
    'power-bench',
    'emf-bench',
    'rc-bench',
  ] as const;
  it('starts a by-hand guide whose base is kept in a store with taking it out and setting it at a free place (Phase N7a)', () => {
    for (const [experiment, store, shelf, benches] of [
      ['newtons-second-law', 'long-rack', 'L1', HALL_RING],
      ['moment-of-force', 'cabinet-f', 'F4', HALL_RING],
      ['ohms-law', 'cabinet-e', 'E4', HALL_RING],
      ['collisions', 'long-rack', 'L2', HALL_RING], // Phase N7b
      ['mechanical-energy', 'long-rack', 'L3', HALL_RING],
      // A base of the bay or the booth is set down on a bench of its own room.
      ['circular-motion', 'deep-shelves', 'S1', HALL_RING],
      ['ac-generator', 'deep-shelves', 'S1', HALL_RING],
      ['liquid-pressure', 'deep-shelves', 'S2', HALL_RING],
      ['projectile-motion', 'deep-shelves', 'S2', HALL_RING],
      ['measuring-speed', 'deep-shelves', 'S3', HALL_RING],
      ['buoyancy', 'deep-shelves-2', 'T1', HALL_RING],
      ['sound-frequency', 'physics-lab/deep-shelves-2', 'T1', ['sound-bench']],
      ['standing-wave', 'physics-lab/deep-shelves-2', 'T2', ['string-bench']],
      ['electric-field', 'physics-lab/deep-shelves-2', 'T3', ['field-bench']],
      ['ripple-tank', 'physics-lab/deep-shelves-3', 'U1', ['ripple-bench']],
      ['speed-of-sound', 'physics-lab/deep-shelves-3', 'U2', ['tube-bench']],
      ['resonance', 'physics-lab/deep-shelves-3', 'U3', ['resonance-bench']],
      ['force-composition', 'cabinet-i', 'I1', HALL_RING],
      ['magnetic-force', 'cabinet-i', 'I1', HALL_RING],
      ['induction', 'cabinet-i', 'I2', HALL_RING],
      ['radioactive-decay', 'cabinet-i', 'I2', HALL_RING],
      ['specific-heat', 'cabinet-i', 'I3', HALL_RING],
      ['latent-heat', 'cabinet-i', 'I3', HALL_RING],
      ['boyle', 'cabinet-i', 'I3', HALL_RING],
      ['electrical-power', 'cabinet-i', 'I4', HALL_RING],
      ['cell-emf', 'cabinet-i', 'I4', HALL_RING],
      ['capacitor', 'cabinet-i', 'I4', HALL_RING],
      ['refraction', 'cabinet-g', 'G4', ['refraction-bench']],
      ['reflection', 'cabinet-g', 'G4', ['mirror-bench']],
      ['charles', 'cabinet-g', 'G4', ['charles-bench']],
      ['inclined-plane', 'physics-lab/long-rack-2', 'M1', ['incline-bench']],
      ['converging-lens', 'physics-lab/long-rack-2', 'M2', ['lens-bench']],
      ['double-slit', 'physics-lab/long-rack-2', 'M3', ['young-bench']],
    ] as const) {
      const guide = game.wallScreen.guideOf('physics-lab', experiment)!;
      expect(guide.byHand, experiment).toBe(true);
      const [take, place] = guide.steps;
      expect(take, experiment).toMatchObject({
        id: 'take.base',
        kind: 'take',
        done: { kind: 'state', key: OUT_KEY, value: true },
        objects: [store, guide.station.id],
      });
      const baseName = game.content.items.get(guide.station.item).displayName;
      const storeName = store.includes('long-rack')
        ? 'Long-item rack'
        : store.includes('deep')
          ? 'Deep shelves'
          : 'Glass-fronted cabinet';
      expect(take?.instruction, experiment).toContain(baseName);
      expect(take?.instruction, experiment).toContain(storeName);
      expect(take?.instruction, experiment).toContain(shelf);
      expect(take?.instruction, experiment).toContain('E');
      expect(take?.vi?.instruction, experiment).toContain(shelf);
      // The store outlined first, then the benches with a free work position: the ring's three
      // emptied by N7a among them, never one an apparatus stands at.
      expect(place, experiment).toMatchObject({
        id: 'place.base',
        kind: 'place',
        done: { kind: 'state', key: AT_WORK_KEY, value: true },
      });
      expect(place?.instruction, experiment).toContain(baseName);
      expect(place?.objects[0]).toBe(guide.station.id);
      expect(place?.objects).toEqual(expect.arrayContaining([...benches]));
      expect(guide.equipment[0]).toMatchObject({ shelf, count: 1 });
    }
    // A base that stays where it is placed (the pendulum's stand) has no such steps.
    const pendulum = game.wallScreen.guideOf('pendulum-bay', 'pendulum');
    expect(pendulum?.steps.some((s) => s.id === 'take.base') ?? false).toBe(false);
  });

  it('puts every guide among the tasks: unlisted, valid, its objects in its lab, in Vietnamese', () => {
    const guides = game.content.tasks.all().filter((t) => t.id.startsWith('guide.'));
    expect(guides.length).toBeGreaterThan(30);
    for (const task of guides) {
      expect(() => TaskDefinitionSchema.parse(task)).not.toThrow();
      expect(task.listed).toBe(false);
      expect(task.vi?.title).toMatch(/^Hướng dẫn: /);
      const lab = game.content.scenes
        .all()
        .find((s) => s.kind === 'world' && s.rooms.includes(task.room));
      const placed = new Set(
        (lab?.kind === 'world' ? lab.rooms : [task.room]).flatMap((r) =>
          roomOf(r).placements.map((p) => `${r}/${p.id}`),
        ),
      );
      for (const step of task.steps) {
        for (const id of step.objects) {
          expect(placed.has(taskObjectEntity(task.room, id)), `${task.id} ${id}`).toBe(true);
        }
      }
    }
    expect(game.tasks.offered('physics-lab').some((t) => t.id.startsWith('guide.'))).toBe(false);
  });

  it('follows a guide from the screen, and shows its experiment', () => {
    expect(game.wallScreen.guide('physics-lab', 'pendulum')).toBe(true);
    expect(game.tasks.active?.task.id).toBe(guideTaskId('pendulum'));
    expect(game.wallScreen.chosen).toBe('pendulum');
    expect(changed.at(-1)).toEqual({ experimentId: 'pendulum' });
    expect(game.wallScreen.guiding('pendulum')).toBe(true);
    const guide = game.wallScreen.guideOf('physics-lab', 'pendulum')!;
    expect(game.wallScreen.ticks(guide).every((t) => !t)).toBe(true);
    game.wallScreen.stopGuiding();
    expect(game.tasks.active).toBeNull();
  });

  it('leads the pendulum’s guide from its corner to its cabinet in the hall: outlined, a path', async () => {
    await game.scenes.load('physics-lab');
    placePlayer(game, [25.9, 0, -2.9]); // in the corner, where the desk stood
    for (let i = 0; i < 30; i++) game.update(1 / 60);
    expect(game.wallScreen.guide('physics-lab', 'pendulum')).toBe(true);
    const active = game.tasks.active!;
    expect(active.task.room).toBe('pendulum-bay');
    expect(active.step.id).toBe('take.boss-clamp'); // kept on B2, in cabinet B
    expect(active.objects).toEqual(['physics-lab/cabinet-b', 'pendulum-bay/pendulum-boss-clamp']);
    for (let i = 0; i < 30; i++) game.update(1 / 60); // the guide looks again 4 times a second
    // The cabinet is an entity of the scene (the piece is in its stock: none yet): outlined.
    expect(game.taskGuide.objects).toEqual(['physics-lab/cabinet-b']);
    // The path ends beside cabinet B (at 2.2, −11.75 on the hall's north wall), within reach.
    const path = game.taskGuide.path;
    expect(path.length).toBeGreaterThanOrEqual(4);
    const [x, z] = [path.at(-2)!, path.at(-1)!];
    expect(Math.hypot(x - 2.2, z + 11.75)).toBeLessThan(1.6);
    expect(Math.hypot(path[0]! - 25.9, path[1]! + 2.9)).toBeLessThan(0.5);
    game.wallScreen.stopGuiding();
  });
  // Phase N5-C: standing waves, the speed of sound and the frequency of a sound (the dark booth),
  // the electric field (a simulation, the booth) and radioactive decay (the hall), by hand: their
  // pieces with the shelves they are kept on, each taken; the apparatus no line of its own.
  it.each([
    [
      'physics-lab',
      'standing-wave',
      {
        frame: ['T2', 1], // Phase N7b: the string bench itself, kept on the deep shelves
        vibrator: ['F1', 1],
        pulley: ['B3', 1],
        string: ['B3', 1],
        hanger: ['B4', 1],
        mass: ['B4', 3],
        generator: ['F1', 1],
        rule: ['A2', 1],
      },
    ],
    [
      'physics-lab',
      'speed-of-sound',
      {
        frame: ['U2', 1], // Phase N7b: the tube stand itself, kept on the deep shelves
        tube: ['F2', 1],
        fork: ['F2', 3],
        scale: ['A2', 1],
        microphone: ['F2', 1],
      },
    ],
    [
      'physics-lab',
      'sound-frequency',
      {
        frame: ['T1', 1], // Phase N7b: the oscilloscope bench itself, kept on the deep shelves
        fork: ['F2', 5],
        microphone: ['F2', 1],
        scope: ['F4', 1],
        readout: ['F4', 1],
      },
    ],
    [
      'physics-lab',
      'electric-field',
      { frame: ['T3', 1], probe: ['F4', 1] }, // Phase N7b: the display itself, on the deep shelves
    ],
    [
      'physics-lab',
      'radioactive-decay',
      {
        frame: ['I2', 1], // Phase N7b: the counter's holder itself, kept in cabinet I
        tube: ['H1', 1],
        counter: ['H1', 1],
        timer: ['A1', 1],
        tongs: ['H2', 1],
        source: ['H2', 1],
      },
    ],
  ] as const)(
    'lists %s/%s by hand (Phase N5-C): its pieces with their shelves',
    (scene, id, want) => {
      const guide = game.wallScreen.guideOf(scene, id)!;
      expect(guide.byHand).toBe(true);
      const lines = Object.fromEntries(
        guide.equipment.map((e) => [e.piece?.id ?? '', [e.shelf, e.count]] as const),
      );
      expect(lines).toEqual(want);
    },
  );
});
