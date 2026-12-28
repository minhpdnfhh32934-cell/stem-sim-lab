// Test helper (imported only by *.test.ts files): a player who does an experiment from its first
// step to its results with nothing but the hands before the camera (`Hands`: what SimLab says of
// them, src/input/hand/play.ts), following the guide card. It is set down where each thing can be
// reached (walking by hand is handInput.test.ts's) and does all the rest by hand: it looks with an
// open hand, takes, fits, turns and starts with a fist, and drags with a closed hand.
import { rotate, type Vec3 } from '../core/math';
import type { Game } from '../game/Game';
import { mountPoint } from '../game/fitTesting';
import { BEFORE_STATION_SHELF, beforeShelf, walk } from '../game/stockTesting';
import { lookAt, placePlayer } from '../game/testing';
import { edgeNodes, minusPost, nodeAt, plusPost } from '../gameplay/circuit/board';
import { BOARD_TARGET } from '../gameplay/circuit/CircuitSystem';
import { wrapAngle } from '../gameplay/experiment/fitting';
import type { InteractionAction } from '../gameplay/interaction/InteractionSystem';
import { isTablet } from '../gameplay/tablet/tabletRules';
import { slotTarget } from '../gameplay/storage/StockSystem';
import { fistActions } from './handInput';
import { type Hands, pointsOf, standsAt, STILL, stockedFor } from './handPlayTesting';

const apart = ([x, , z]: Readonly<Vec3>, px: number, pz: number) => Math.hypot(x - px, z - pz);
const middle = (a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 => [
  (a[0] + b[0]) / 2,
  (a[1] + b[1]) / 2,
  (a[2] + b[2]) / 2,
];
/** A circuit to build: the edge each part goes on and its leads (their stations' own tests). */
interface Circuit {
  readonly parts: Readonly<Record<string, number>>;
  readonly leads: (readonly [number | '+' | '-', number | '+' | '-'])[];
}
const oneResistor = (): Circuit => ({
  parts: { switch: 0, ammeter: 1, resistor: 2, voltmeter: 4 },
  leads: [
    ['+', 0],
    [3, '-'],
    [2, 5],
    [6, 3],
  ],
});
const CIRCUITS: Record<string, () => Circuit> = {
  'phys-electricity/circuit': oneResistor,
  'phys-electricity/power': oneResistor,
  'phys-electricity/emf': () => ({
    parts: { switch: 0, ammeter: 1, rheostat: 2, cell: 4, voltmeter: 9 },
    leads: [
      [5, 0],
      [3, 6],
      [5, 11],
      [12, 6],
    ],
  }),
  'phys-electricity/rc': () => ({
    parts: { switch: 0, resistor: 1, capacitor: 2 },
    leads: [
      ['+', 0],
      [3, '-'],
    ],
  }),
};
/** Optional pieces without which nothing measured can be read: the guide does not ask for them. */
const INSTRUMENTS: Record<string, readonly string[]> = {
  'phys-dynamics/incline': ['logger', 'sensor'],
};
const LAUNCHER = 'phys-kinematics/launcher';
const ways = ['turn-up', 'turn-down'];
type Wants = (action: InteractionAction) => boolean;

export class HandPlayer {
  /** What its hands did, in order: `fist <action>`, `choice <action>` or `drag <piece>`. */
  readonly log: string[] = [];
  private readonly game: Game;
  private readonly circuit: Circuit | undefined;
  private wired = false;

  constructor(
    private readonly hands: Hands,
    private readonly stationId: string,
  ) {
    this.game = hands.game;
    this.circuit = CIRCUITS[stationId]?.();
  }

  /** The experiment to its results; throws with the guide's words where it cannot go on. */
  play(): void {
    const { assembly, stations } = this.game;
    if (this.stationId === LAUNCHER) {
      const why = this.launch();
      if (why) throw new Error(why);
      return;
    }
    let instruments = INSTRUMENTS[this.stationId] ?? [];
    let last = '';
    let same = 0;
    for (let i = 0; i < 160; i++) {
      if (stations.reached(this.stationId, 'viewed')) return;
      const next = assembly.guide(this.stationId);
      const now = `${next?.kind}:${next?.step ?? ''}:${next?.entityId ?? ''}:${this.game.interaction.heldId ?? ''}`;
      same = now === last ? same + 1 : 0; // a piece may have more than one screw to do up
      if (!next || same > 4) throw new Error(`stuck at ${now} (${next?.text})`);
      last = now;
      const [instrument] = instruments;
      const fits = instrument !== undefined && (next.kind === 'setting' || next.kind === 'run');
      if (fits) instruments = instruments.slice(1);
      const why = fits ? this.instrument(instrument) : this.act(next);
      if (why) throw new Error(`${now}: ${why} (${next.text})`);
    }
    throw new Error('no end');
  }

  private act(next: NonNullable<ReturnType<Game['assembly']['guide']>>): string | null {
    const { stations, interaction } = this.game;
    const view = stations.view(this.stationId);
    const step = view?.setup.find((s) => s.step.id === next.step)?.step;
    const { entityId } = next;
    // Its parts and leads are laid in the circuit's own order: the guide's is by what each is for.
    if (this.circuit && !this.wired && step && step.place in this.circuit.parts) {
      this.wired = true;
      return this.wire(this.circuit);
    }
    switch (next.kind) {
      case 'fetch':
        if (entityId) return this.pickUp(entityId);
        return step ? this.fetch(step.place) : 'no step';
      case 'open':
        if (entityId && interaction.heldId !== entityId) return this.pickUp(entityId);
        return this.fit(next.socket ?? `${this.stationId}/${step?.mount}`);
      case 'finish':
        return this.fist(entityId, (a) => a.id === 'finish');
      case 'step': {
        if (!step || !entityId) return 'no step';
        if (step.by === 'adjust' && step.adjust?.of === 'slide') {
          return this.drag(entityId, 'slide', 0, step.adjust.tolerance);
        }
        if (step.by === 'slide') return this.drag(entityId, 'slide', null);
        return this.turn(entityId, () => {
          const value = this.game.entityStates.get(entityId, step.adjust?.of ?? 'turn');
          return this.stepDone(next.step) ? 0 : 1 + Math.abs(typeof value === 'number' ? value : 0);
        });
      }
      case 'setting':
        return this.wired ? this.throwSwitch() : this.setting(entityId);
      case 'run':
        if (this.wired) return this.throwSwitch();
        return this.run(entityId, next.key ?? null);
      case 'running': {
        for (let s = 0; s < 1200; s++) {
          if (stations.view(this.stationId)?.session.state !== 'running') return null;
          this.hands.frames(60);
        }
        return 'the run does not end';
      }
      case 'results':
        if (interaction.heldId !== null) return 'something is held';
        if (entityId === null) return this.readOnTablet();
        return this.fist(entityId, (a) => a.id === 'view-results');
      default:
        return `nothing for ${next.kind}`;
    }
  }

  /**
   * The results on a Lab tablet: taken with a fist, opened by the choice; in its panel the hand is a
   * pointer (handCursor.test.ts), so its buttons are only called here.
   */
  private readOnTablet(): string | null {
    const { game, hands } = this;
    const [to] = standsAt(game, this.stationId);
    if (!to) return 'no stand';
    const docks = game.stock
      .slotsIn(game.state.session.sceneId ?? '')
      .filter((s) => isTablet(s.item))
      .sort((a, b) => apart(a.center, to[0], to[2]) - apart(b.center, to[0], to[2]));
    let why: string | null = 'no tablet';
    // The nearest that comes along: a straight walk may pass a bench that holds it back.
    for (const slot of docks.slice(0, 4)) {
      const piece = slot.pieces.find((p) => game.stock.isStored(p.entityId));
      if (!piece) continue;
      const stands = [1.1, 1.3].map((out) => beforeShelf(game, piece.entityId, out));
      why = this.fist(slotTarget(slot), (a) => a.id === 'take-piece', stands, [slot.center]);
      if (why) continue;
      this.backOff();
      walk(game, [[to[0], 0, game.state.player.position[2]], to]);
      hands.frames(60);
      if (game.interaction.heldId === null) {
        why = 'every tablet was left behind';
        continue;
      }
      hands.fist();
      if (hands.asked) hands.pick('Open the tablet');
      if (!game.tablet.open) return 'the tablet does not open';
      why = game.tablet.connect(this.stationId);
      if (why === null) game.tablet.resultsShown();
      return why;
    }
    return why;
  }

  /** An optional piece from its shelf onto its place, its lead plugged in. */
  private instrument(id: string): string | null {
    const { stations } = this.game;
    const step = stations.view(this.stationId)?.setup.find((s) => s.step.id === id)?.step;
    const socket = stations.dropSockets(this.stationId).find((s) => s.step === id);
    if (!step || !socket) return `no ${id}`;
    return this.fetch(step.place) ?? this.fit(`${socket.holder.id}/${socket.mount.id}`);
  }

  /**
   * The projectile launcher, worked on its floor pad: its card asks for a bench first, its board does
   * not. The tape on its foot, a ball from the cart into the barrel, the cord, the tape read.
   */
  private launch(): string | null {
    const { game, hands, stationId } = this;
    const state = () => game.stations.view(stationId)?.session.state;
    const why =
      this.instrument('tape') ??
      this.fist('phys-kinematics/ball-1', (a) => a.id === 'grab', [[1.25, 0, -3.6]]) ??
      this.fist(stationId, (a) => a.id === 'load') ??
      this.fist(stationId, (a) => a.id === 'trigger');
    if (why) return why;
    for (let s = 0; s < 20 && state() === 'running'; s++) hands.frames(60);
    return this.fist(`${stationId}-tape`, (a) => a.id === 'view-results');
  }

  private stepDone(id: string | null): boolean {
    const setup = this.game.stations.view(this.stationId)?.setup ?? [];
    return setup.find((s) => s.step.id === id)?.done === true;
  }

  /** The piece for part `place`, from its shelf into the hand. */
  private fetch(place: string): string | null {
    const { game, hands } = this;
    const stocked = stockedFor(game, this.stationId, place);
    if (!stocked) return `no ${place} on a shelf`;
    const { slot, id } = stocked;
    const stands = [BEFORE_STATION_SHELF, 1.3].map((out) => beforeShelf(game, id, out));
    const { cabinetId, kind } = slot.shelf;
    if (kind === 'cabinet' && game.entityStates.get(cabinetId, 'open') !== true) {
      const why = this.fist(cabinetId, (a) => a.id === 'open', stands);
      if (why) return why;
      hands.frames(90);
    }
    const why = this.fist(slotTarget(slot), (a) => a.id === 'take-piece', stands, [slot.center]);
    if (why) return why;
    this.backOff();
    return game.interaction.heldId ? null : 'nothing came into the hand';
  }

  /** A piece lying about, into the hand. */
  private pickUp(id: string): string | null {
    const [x, , z] = this.game.world.entity(id)?.pose.position ?? [0, 0, 0];
    const around = [0, 1, 2, 3, 4, 5, 6, 7].map((k): Vec3 => {
      const a = (k * Math.PI) / 4;
      return [x + 1.1 * Math.sin(a), 0, z + 1.1 * Math.cos(a)];
    });
    return this.fist(id, (a) => a.id === 'grab', around);
  }

  /** A few steps back with the V sign, clear of the shelf. */
  private backOff(): void {
    this.hands.set({ walk: -1 });
    this.hands.frames(24);
    this.hands.set({ walk: 0 });
    this.hands.frames(6);
  }

  /** What is held onto socket "<holder>/<mount>". */
  private fit(socket: string): string | null {
    const cut = socket.lastIndexOf('/');
    const holder = socket.slice(0, cut);
    const at = mountPoint(this.game, holder, socket.slice(cut + 1));
    const around = [0, 0.03, -0.03, 0.07].flatMap((y) =>
      [0, 0.04, -0.04].map((x): Vec3 => [at[0] + x, at[1] + y, at[2]]),
    );
    // A socket out of reach (under the pendulum frame's beam, 3.6 m up): aimed at the frame's foot.
    const points =
      at[1] < 2.5
        ? [...around, ...pointsOf(this.game, holder)]
        : pointsOf(this.game, this.stationId);
    const why = this.fist(null, (a) => a.id === 'attach', undefined, points);
    if (why) return why;
    return this.game.interaction.heldId === null ? null : 'it stayed in the hand';
  }

  /** A point of the baseboard's face, in the world. */
  private onBoard([x, z]: readonly [number, number], over = 0.015): Vec3 {
    const { position, rotation } = this.board.pose;
    const at = rotate(rotation, [x, over, z], [0, 0, 0]);
    return [position[0] + at[0], position[1] + at[1], position[2] + at[2]];
  }

  private get board() {
    const { stations, world, circuits } = this.game;
    const id = stations.pieceEntityId(this.stationId, 'board') ?? '';
    const pose = world.entity(id)?.pose;
    const board = circuits.board(id);
    if (!pose || !board) throw new Error(`${this.stationId}: no baseboard`);
    return { target: `${id}${BOARD_TARGET}`, spec: board.spec, pose };
  }

  /** The circuit: each part between its two holes (a meter zeroed first), then its leads. */
  private wire({ parts, leads }: Circuit): string | null {
    const { target, spec } = this.board;
    const hole = (n: number) => this.onBoard(nodeAt(spec, n));
    for (const [place, edge] of Object.entries(parts)) {
      const why = this.fetch(place) ?? this.zero(place);
      if (why) return `${place}: ${why}`;
      const [a, b] = edgeNodes(spec, edge);
      const on = [middle(hole(a), hole(b))];
      const plugged = this.fist(target, (act) => act.id === 'plug-in', undefined, on);
      if (plugged) return `${place}: ${plugged}`;
    }
    for (const end of leads.flat()) {
      const node = end === '+' ? plusPost(spec) : end === '-' ? minusPost(spec) : end;
      const why = this.fist(target, (act) => act.id === 'lead', undefined, [hole(node)]);
      if (why) return `lead at ${end}: ${why}`;
    }
    return null;
  }

  /** K on the board: the circuit's RUN. */
  private throwSwitch(): string | null {
    const { target, spec } = this.board;
    const [a, b] = edgeNodes(spec, this.circuit?.parts.switch ?? 0);
    const on = [a, b].map((n) => this.onBoard(nodeAt(spec, n), 0.03)) as [Vec3, Vec3];
    return this.fist(target, (act) => act.id === 'work', undefined, [middle(...on)]);
  }

  /** The held meter set down, its needle turned to 0 there, and taken up again. */
  private zero(place: string): string | null {
    const { game, hands, stationId } = this;
    const id = game.interaction.heldId ?? '';
    const setup = game.stations.view(stationId)?.definition.workspace?.setup ?? [];
    if (!setup.some((s) => s.place === place && s.adjust?.kind === 'zero')) return null;
    const [stand] = standsAt(game, stationId);
    if (!stand) return 'no stand';
    const [x, , z] = game.world.entity(stationId)?.pose.position ?? stand;
    // On the floor behind the player, where there is room.
    walk(game, [stand]);
    this.look([stand[0] + (stand[0] - x) * 0.6, 0, stand[2] + (stand[2] - z) * 0.6]);
    hands.frames(12);
    hands.fist();
    this.settle();
    if (game.interaction.heldId !== null) return 'it is not set down';
    const off = () => {
      const turn = game.entityStates.get(id, 'turn');
      return typeof turn === 'number' ? Math.abs(turn) : 0;
    };
    return this.turn(id, off) ?? this.pickUp(id);
  }

  /** A screw or a knob turned a step at a time, up or down, until `off` (how far it is off) is 0. */
  private turn(id: string, off: () => number): string | null {
    let way = 0;
    for (let i = 0, last = off(); i < 40 && last !== 0; i++) {
      const why = this.fist(id, (a) => a.repeats === true && ways[way % 2] === a.id);
      if (why && i > 1) return why;
      const now = off();
      if (why || now >= last) way++; // the wrong way, or at its stop
      last = now;
    }
    return off() === 0 ? null : 'turned, but it is not done';
  }

  private setting(id: string | null): string | null {
    if (id === null) return 'no piece';
    const why = this.fist(id, (a) => a.repeats === true);
    return why === null ? null : this.drag(id, null, null);
  }

  private run(id: string | null, key: string | null): string | null {
    if (id === null) return 'no piece';
    if (key === 'drag') {
      // Drawn one way or the other: the wrong way it stands at its stop, and let go there it rests.
      for (const way of [
        [0.15, 0.1],
        [-0.45, 0],
        [0.45, 0],
        [0, 0.45],
        [0, -0.45],
        [0, -0.45],
      ] as const) {
        const why = this.drag(id, 'draw', null, 0, way);
        if (why) return why;
        const state = this.game.stations.view(this.stationId)?.session.state;
        if (state === 'running' || state === 'completed') return null;
      }
      return 'let go, it does not run';
    }
    return this.fist(id, (a) => ['trigger', 'release', 'switch-on', 'toggle'].includes(a.id));
  }

  /**
   * Drags part `slide` of `id` with a closed hand: to `to` within `tolerance`, or (null) by a fair
   * share of the reach, then opens the hand.
   */
  private drag(
    id: string,
    slide: string | null,
    to: number | null,
    tolerance = 0,
    [far, down]: readonly [number, number] = [0.12, 0.12],
  ): string | null {
    const { interaction, handles, stations } = this.game;
    const slides = () => interaction.clickAction(id)?.clickOnly === true;
    if (!this.aim(pointsOf(this.game, id), () => interaction.focused?.id === id && slides())) {
      return 'its slide is not to be aimed at';
    }
    this.hands.close();
    this.hands.move(0.05 * (Math.sign(far) || 1), 0, 0.2);
    if (!handles.dragging) return 'it does not take hold';
    this.log.push(`drag ${id}`);
    if (to === null) {
      this.hands.move(far, down, 0.8);
      this.hands.frames(30);
      this.hands.open();
      this.settle();
      return null;
    }
    const value = () => stations.slideValue(id, slide ?? 'slide');
    for (const way of [
      [1, 0],
      [0, 1],
    ] as const) {
      for (let i = 0; i < 30; i++) {
        const from = value();
        if (Math.abs(from - to) <= tolerance / 2) break;
        const probe = 0.02;
        this.hands.move(way[0] * probe, way[1] * probe, 0.3);
        this.hands.frames(8);
        const slope = (value() - from) / probe;
        if (Math.abs(slope) < 1e-9) break;
        const dx = Math.max(-0.2, Math.min(0.2, (to - value()) / slope));
        this.hands.move(way[0] * dx, way[1] * dx, Math.abs(dx) * 15);
        this.hands.frames(8);
      }
    }
    this.hands.open();
    this.settle();
    return Math.abs(value() - to) <= tolerance ? null : `it stands at ${value()}, not ${to}`;
  }

  /** A fist on `id` (null: on whatever is there) for the action `wants`, chosen if it asks. */
  private fist(
    id: string | null,
    wants: Wants,
    stands?: Vec3[],
    points = id === null ? [] : pointsOf(this.game, id),
  ): string | null {
    const { interaction } = this.game;
    let refused = '';
    const found = () => {
      const { focused } = interaction;
      if (!focused || (id !== null && focused.id !== id)) return null;
      const action = fistActions(interaction, focused.id).find(wants);
      const why = action ? interaction.blockedReason(focused.id, action) : null;
      if (why) refused = why;
      return action && why === null ? action : null;
    };
    if (!this.aim(points, () => found() !== null, stands)) {
      return `not to be aimed at${refused && `: ${refused}`}`;
    }
    const action = found();
    if (!action) return 'it went out of the aim';
    this.hands.fist();
    this.log.push(`${this.hands.asked ? 'choice' : 'fist'} ${action.id}`);
    if (this.hands.asked) {
      this.hands.pick(action.label);
      this.hands.input.cancel();
    }
    this.settle();
    return null;
  }

  /** What was asked for is acted out. */
  private settle(): void {
    this.hands.frames(4);
    for (let i = 0; i < 600 && this.game.actions.busy; i++) this.hands.frames(1);
    this.hands.frames(20);
  }

  /**
   * Finds the stand and the point from which `ok` holds, then looks there with an open hand from half
   * a radian aside; false where there is none.
   */
  private aim(
    points: readonly Vec3[],
    ok: () => boolean,
    stands = standsAt(this.game, this.stationId),
  ): boolean {
    const { game, hands } = this;
    const wait = game.interaction.heldId === null ? 2 : 12;
    for (const stand of stands) {
      // What is held comes along on foot; it would be left behind by a leap.
      if (game.interaction.heldId === null) placePlayer(game, stand);
      else walk(game, [stand]);
      hands.frames(12);
      for (const point of points) {
        lookAt(game, point);
        hands.frames(wait);
        if (!ok()) continue;
        const [x, , z] = stand;
        const [dx, dz] = [point[0] - x, point[2] - z];
        this.look([x + 0.88 * dx + 0.48 * dz, point[1], z + 0.88 * dz - 0.48 * dx]);
        this.look(point);
        hands.frames(12);
        if (ok()) return true;
      }
    }
    return false;
  }

  /** Looks at `point` with an open hand. */
  private look(point: Vec3): void {
    const { player } = this.game.state;
    for (let i = 0; i < 300; i++) {
      const [x, y, z] = player.position;
      const [dx, dy, dz] = [point[0] - x, point[1] - y - player.eyeHeight, point[2] - z];
      const right = wrapAngle(player.yaw - Math.atan2(-dx, -dz));
      const down = player.pitch - Math.atan2(dy, Math.hypot(dx, dz));
      if (Math.abs(right) < 0.002 && Math.abs(down) < 0.002) return;
      const { lookX, lookY } = this.hands.play ?? STILL;
      this.hands.set({ lookX: lookX + right * 0.05, lookY: lookY + down * 0.08 });
      this.hands.frames(1);
    }
  }
}
