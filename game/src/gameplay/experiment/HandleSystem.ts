import { Disposables, type EventBus } from '../../core/EventBus';
import type { Texts } from '../../core/i18n';
import { clamp, rotate, type Vec3 } from '../../core/math';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { GameState } from '../../game/GameState';
import type { ExperimentParameter } from '../../simulation/experiment';
import type { World, WorldEntity } from '../../world/World';
import { aimRay } from '../interaction/aim';
import type { InteractionAction } from '../interaction/InteractionSystem';
import type { ItemDefinition } from '../item';
import type { InputState } from '../player/InputState';
import type { BenchView, HandSlide, StationView } from './StationSystem';

export type BenchHandle = NonNullable<NonNullable<ItemDefinition['bench']>['handles']>[number];

export interface HandleSystemDeps {
  state: GameState;
  input: InputState;
  events: EventBus<GameEvents>;
  world: World;
  texts: Texts;
  /** How far the player reaches (m): a part further along the view is not taken. */
  reach: number;
  stations: {
    view(stationId: string): StationView | null;
    placeByHand(
      stationId: string,
      kind: 'variable' | 'parameter',
      key: string,
      value: number,
    ): boolean;
    /** Phase N: a fitted piece's hand slides (world tracks), null when it has none now. */
    handSlides(entityId: string): readonly HandSlide[] | null;
    slideValue(entityId: string, slideId: string): number;
    slideByHand(entityId: string, slideId: string, value: number): boolean;
    /** The hand let go of it (the release piece let go is RUN). */
    letGo(entityId: string, slideId: string): void;
  };
  interaction: {
    readonly focused: { readonly id: string } | null;
    /** What the hands hold: a part is taken with empty hands only (the left button throws). */
    readonly heldId: string | null;
    addOffer(offer: (targetId: string) => InteractionAction | null): () => void;
    /** The click a target's own actions offer (a zero screw turned down), not another system's. */
    ownClickAction(targetId: string): InteractionAction | null;
    perform(targetId: string, actionId: string): boolean;
  };
}

export interface Aimed {
  readonly entity: WorldEntity;
  /** A bench's handle, or a fitted piece's hand slide (Phase N: `world` true). */
  readonly handle: BenchHandle | HandSlide;
}

/** Whether a handle is a fitted piece's hand slide, its track already in the world. */
const isSlide = (handle: BenchHandle | HandSlide): handle is HandSlide =>
  (handle as Partial<HandSlide>).world === true;

interface Drag extends Aimed {
  /** The part's value less the view's at the grab, so it does not jump to the view. */
  offset: number;
  /**
   * Fine adjust (Shift held, owner's decision 2026-12-05): the part moves a quarter of what the view
   * does along its track, from `fineBase` where the view was at `fineAlong` when Shift went down.
   */
  fine: boolean;
  fineBase: number;
  fineAlong: number;
  /** The setting last asked for (a parameter's), so a command goes only on a change. */
  last: number;
  /** Where it was drawn last frame (m along its track), and whether it rests at an end. */
  value: number;
  atEnd: boolean;
  /** A fitted piece's slide: whether the station took a setting from this hold yet. */
  taken: boolean;
  /** Taken by a hand before the camera (the mouse's button may hold it on). */
  readonly hand: boolean;
}

/**
 * Speeds along its track (m/s) at which a part striking an end is told (HandleHitLimit): a soft
 * knock from the first, a loud clank and a burst from the second (audio and render read them).
 */
export const HANDLE_HIT_SOFT = 0.15;
export const HANDLE_HIT_HARD = 0.6;
/** A fitted piece's slide under fine adjust (Shift held) moves this share of what the view does. */
export const FINE_ADJUST = 0.25;

/** A closed hand moved this much of its reach takes a part along its whole track (`InputState.grip`). */
const HAND_SPAN = 0.5;
/**
 * It does so from this speed on (reach/s). Slower, the part moves less, down to SLOW of it, or on a
 * scale down to one graduation for NOTCH of reach: a hand in the air is steadied, not only slowed.
 */
const HAND_QUICK = 0.3;
const HAND_SLOW = 0.15;
const HAND_NOTCH = 0.01;
/** A track seen shorter than this share of its length runs away from the eye: up is away then. */
const END_ON = 0.15;

/**
 * Where a slide let go at `value` settles (owner's decision 2026-12-05): on its scale's nearest
 * graduation (multiples of `notch`, the slide's unit) when within a third of a graduation of it
 * and inside `range`; else where it was let go, so a setup left off its mark still runs off it.
 */
export function snapToNotch(
  value: number,
  notch: number,
  range: readonly [number, number],
): number {
  const mark = Math.round(Math.round(value / notch) * notch * 1e9) / 1e9 + 0; // never −0
  if (mark < range[0] || mark > range[1]) return value;
  return Math.abs(value - mark) <= notch / 3 + 1e-12 ? mark : value;
}

/** How far (m) a part leaves an end before it may strike it again: no repeats while pressed on it. */
const REARM = 0.005;

/**
 * The end a part at `value` rests on, struck this frame: its speed (m/s) from `before` toward
 * `wanted` (where the hand took it, unclamped) over `dt`, or null when it is not at an end, was
 * there already, or `dt` is 0. `drag.atEnd` is kept (re-armed only REARM away from both ends).
 */
export function strikeSpeed(
  drag: { atEnd: boolean },
  before: number,
  wanted: number,
  value: number,
  range: readonly [number, number],
  dt: number,
): number | null {
  const [low, high] = range;
  if (value > low && value < high) {
    if (value - low > REARM && high - value > REARM) drag.atEnd = false;
    return null;
  }
  if (drag.atEnd) return null;
  drag.atEnd = true;
  return dt > 0 ? Math.abs(wanted - before) / dt : null;
}

const dot = (a: Readonly<Vec3>, b: Readonly<Vec3>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * The value v at which the line `origin` + `axis`·v passes nearest the ray `eye` + `dir`·s (unit
 * dir), or null when they run (almost) parallel: no value is better than another. The axis is a
 * unit's step along the line: unit for a length, longer for a value with another scale (Phase N3:
 * a height along a sloping ramp).
 */
export function valueNearestRay(
  origin: Readonly<Vec3>,
  axis: Readonly<Vec3>,
  eye: Readonly<Vec3>,
  dir: Readonly<Vec3>,
): number | null {
  const w: Vec3 = [origin[0] - eye[0], origin[1] - eye[1], origin[2] - eye[2]];
  const b = dot(axis, dir);
  const square = dot(axis, axis);
  const denom = square - b * b;
  if (denom < 1e-6 * square) return null;
  return (b * dot(dir, w) - dot(axis, w)) / denom;
}

/**
 * A parameter's setting nearest `value`: its nearest preset, or the nearest point of its step grid
 * from min (max itself at the top) — what the desk could set, so the session takes it.
 */
export function nearestSetting(p: ExperimentParameter, value: number): number {
  if (p.presets.length > 0) {
    let best = p.presets[0]?.value ?? p.min;
    for (const { value: v } of p.presets)
      if (Math.abs(v - value) < Math.abs(best - value)) best = v;
    return best;
  }
  const v = clamp(value, p.min, p.max);
  if (v === p.max) return v;
  const step = p.step ?? (p.max - p.min) / 20;
  return Math.round((p.min + Math.round((v - p.min) / step) * step) * 1e9) / 1e9;
}

/**
 * Apparatus parts slid by hand (Phú 2026-11-30: "cầm vật di chuyển qua lại ở trong khung đường
 * đó, không thể cầm ra ngoài"): an item's `bench.handles`. Aimed at on its apparatus, a part is
 * offered first ("Drag the glider"); the left mouse button held (Phú 2026-11-30: no E), the view
 * slides it along its track, never off it; striking an end fast is told (HandleHitLimit). A closed
 * hand before the camera holds the part as that button does, and moves it itself (`InputState.grip`).
 * A part that is a parameter sets it with the desk's own command (`ExperimentCommand` set: the
 * station's rules, locks and other players as for the dial), snapped to a setting; one drawn from
 * a model variable is left where the hand puts it (`stations.placeByHand`) until a run starts from
 * the model's start. Refused while a run goes. Moves no body and no mesh: the rig draws the pose.
 */
export class HandleSystem implements GameSystem {
  readonly id = 'handles';
  private readonly subscriptions = new Disposables();
  private aimed: Aimed | null = null;
  private drag: Drag | null = null;
  private readonly actions = new Map<string, InteractionAction>();
  private readonly eye: Vec3 = [0, 0, 0];
  private readonly dir: Vec3 = [0, 0, 0];
  private readonly origin: Vec3 = [0, 0, 0];
  private readonly axis: Vec3 = [0, 0, 0];
  private readonly point: Vec3 = [0, 0, 0];
  /** Where a track's point and the next one are seen (`seen`). */
  private readonly from: Vec3 = [0, 0, 0];
  private readonly to: Vec3 = [0, 0, 0];
  /** What the HUD was last told (HandleAimChanged): the part aimed at, and whether it slides. */
  private told: { handle: BenchHandle | null; sliding: boolean } = { handle: null, sliding: false };
  private readonly normal: Vec3 = [0, 0, 0];

  constructor(private readonly deps: HandleSystemDeps) {}

  init(): void {
    this.subscriptions.add(this.deps.interaction.addOffer((targetId) => this.offer(targetId)));
    this.subscriptions.add(
      this.deps.events.subscribe('SceneLoading', () => {
        this.aimed = null;
        this.drag = null;
      }),
    );
  }

  /** The part slid, else the part aimed at, or null (views: its outline; no allocation). */
  get part(): Aimed | null {
    return this.drag ?? this.aimed;
  }

  /** Whether a part is being slid now. */
  get dragging(): boolean {
    return this.drag !== null;
  }

  private get holding(): boolean {
    const { input } = this.deps;
    return input.grip !== null || input.isHeld('throw');
  }

  /** Where the part being slid is (world, into `out`); false when none is. */
  heldAt(out: Vec3): boolean {
    if (!this.drag) return false;
    this.trackPoint(this.drag, this.drag.value);
    for (let i = 0; i < 3; i++) out[i] = this.point[i] ?? 0;
    return true;
  }

  /** Whether the part slid or aimed at takes fine adjust (Shift): a fitted piece's line slide. */
  get fineAdjustable(): boolean {
    const handle = this.drag?.handle ?? this.aimed?.handle;
    return handle !== undefined && isSlide(handle) && !handle.arc && handle.id !== 'draw';
  }

  /** The part being slid now, or null (for tests). */
  get sliding(): { readonly entityId: string; readonly handleId: string } | null {
    const d = this.drag;
    return d ? { entityId: d.entity.id, handleId: d.handle.id } : null;
  }

  update(dt: number): void {
    const { state, input } = this.deps;
    const drag = this.drag;
    if (drag && isSlide(drag.handle)) {
      this.updateSlide(drag, drag.handle, dt);
      return;
    }
    if (drag) {
      const view = this.benchView(drag.entity.id);
      if (
        !this.holding ||
        state.session.phase !== 'playing' ||
        !view ||
        view.session.state === 'running'
      ) {
        this.drag = null;
        this.tell();
        return;
      }
      this.view();
      this.line(drag);
      const { range } = drag.handle;
      const along = valueNearestRay(this.origin, this.axis, this.eye, this.dir);
      let wanted: number;
      if (input.grip) wanted = drag.value + this.byHand(drag, input.grip, dt);
      else {
        if (along === null) return;
        wanted = along + drag.offset;
      }
      const value = clamp(wanted, range[0], range[1]);
      const speed = strikeSpeed(drag, drag.value, wanted, value, range, dt);
      drag.value = value;
      // The mouse may take it over from the hand: it goes on from here, without a jump.
      if (input.grip && along !== null) drag.offset = value - along;
      if (speed !== null && speed >= HANDLE_HIT_SOFT) this.struck(drag, value, speed);
      this.apply(drag, view, value);
      return;
    }
    this.aimed = state.session.phase === 'playing' ? this.aim() : null;
    this.tell();
  }

  /** The prompt follows the part aimed at: told when it, or the sliding, changes (no allocation). */
  private tell(): void {
    const handle = this.drag?.handle ?? this.aimed?.handle ?? null;
    const sliding = this.drag !== null;
    if (handle === this.told.handle && sliding === this.told.sliding) return;
    this.told.handle = handle;
    this.told.sliding = sliding;
    const entity = this.drag?.entity ?? this.aimed?.entity ?? null;
    this.deps.events.publish('HandleAimChanged', { entityId: entity?.id ?? null });
  }

  dispose(): void {
    this.subscriptions.dispose();
    this.aimed = null;
    this.drag = null;
    this.actions.clear();
  }

  /** The aimed part's action on its apparatus, put first (the part held, while it slides). */
  private offer(targetId: string): InteractionAction | null {
    const aimed = this.aimed;
    // While it slides too: the prompt keeps naming the part held.
    if (!aimed || aimed.entity.id !== targetId) return null;
    const key = `${aimed.entity.id}#${aimed.handle.id}`;
    let action = this.actions.get(key);
    if (!action) {
      const { texts, interaction } = this.deps;
      const { handle, entity } = aimed;
      action = {
        id: `slide:${handle.id}`,
        // The HUD adds how to hold it (the mouse's left button, or the touch screen's). A piece
        // with a click of its own (a zero screw) takes it when clicked without being moved.
        get label() {
          const name = texts.of(handle, 'name');
          const click = isSlide(handle) ? interaction.ownClickAction(entity.id) : null;
          return click
            ? texts.ui('handle.dragOrClick', 'Drag the {name} (click: {click})', {
                name,
                click: click.label,
              })
            : texts.ui('handle.drag', 'Drag the {name}', { name });
        },
        click: true,
        clickOnly: true,
        isAvailable: () => true,
        blocked: () =>
          (
            isSlide(handle)
              ? !this.deps.stations.handSlides(entity.id)
              : this.benchView(entity.id)?.session.state === 'running'
          )
            ? texts.ui('handle.running', 'Wait for the run to end.')
            : null,
        perform: () => this.grab(aimed),
      };
      this.actions.set(key, action);
    }
    return action;
  }

  private grab(aimed: Aimed): void {
    // The mouse takes it over from a hand, or that hand closes on it again: the same hold goes on.
    if (this.drag?.hand) return;
    if (isSlide(aimed.handle)) {
      this.grabSlide(aimed, aimed.handle);
      return;
    }
    const view = this.benchView(aimed.entity.id);
    if (!view || view.session.state === 'running') return;
    this.view();
    this.line(aimed);
    const along = valueNearestRay(this.origin, this.axis, this.eye, this.dir);
    const now = this.current(aimed.handle, view);
    const [low, high] = aimed.handle.range;
    this.drag = {
      ...aimed,
      offset: along === null ? 0 : now - along,
      last: now,
      value: now,
      atEnd: now <= low || now >= high,
      taken: false,
      hand: this.deps.input.grip !== null,
      fine: false,
      fineBase: now,
      fineAlong: 0,
    };
    this.tell();
  }

  /** Tells that the part struck the end at `value` at `speed`, where (its track's point there). */
  private struck({ entity, handle }: Drag, value: number, speed: number): void {
    const { origin, axis } = this;
    this.deps.events.publish('HandleHitLimit', {
      entityId: entity.id,
      handleId: handle.id,
      speed,
      position: [
        origin[0] + axis[0] * value,
        origin[1] + axis[1] * value,
        origin[2] + axis[2] * value,
      ],
    });
  }

  // ---- Phase N2 engine: a fitted piece's hand slides ------------------------------------------

  private grabSlide(aimed: Aimed, slide: HandSlide): void {
    const { stations } = this.deps;
    if (!stations.handSlides(aimed.entity.id)) return;
    this.view();
    const along = this.along(slide);
    const now = stations.slideValue(aimed.entity.id, slide.id);
    const [low, high] = slide.range;
    // A swing drawn (the pendulum's bob) follows the view itself: it goes where it is drawn. A part
    // turned about a pivot (the launcher's barrel) keeps its offset, as a line does: taken anywhere
    // within its aim's reach, it does not jump to the view's angle about the pivot.
    // Held by a closed hand it moves from where it is, whatever the view does.
    const follows = slide.arc && slide.id === 'draw' && !this.deps.input.grip;
    const offset = follows || along === null ? 0 : now - along;
    this.drag = {
      ...aimed,
      offset,
      last: now,
      value: now,
      atEnd: now <= low || now >= high,
      taken: false,
      hand: this.deps.input.grip !== null,
      fine: false,
      fineBase: now,
      fineAlong: 0,
    };
    if (!slide.arc && slide.id !== 'draw' && along !== null && this.deps.input.isHeld('run')) {
      this.drag.fine = true;
      this.drag.fineAlong = along;
    }
    if (follows && along !== null) {
      stations.slideByHand(aimed.entity.id, slide.id, clamp(along, low, high));
    } else if (slide.id === 'draw') {
      // Taken hold of where it is (a glider at its start): let go at once, it is released.
      stations.slideByHand(aimed.entity.id, slide.id, now);
    }
    this.tell();
  }

  /** One frame of a slide held: the station takes the value (its rules); let go ends it. */
  private updateSlide(drag: Drag, slide: HandSlide, dt: number): void {
    const { state, input, stations } = this.deps;
    const id = drag.entity.id;
    if (!this.holding || state.session.phase !== 'playing' || !stations.handSlides(id)) {
      this.drag = null;
      // Held and let go where it stood (a hanger already at the distance wanted): its setting is
      // taken there, as when it is slid (its step done). A swing and a draw took it at the grab.
      const inPlace = !drag.taken && !slide.arc && slide.id !== 'draw';
      if (inPlace && state.session.phase === 'playing' && stations.handSlides(id)) {
        // A click, not a drag, on a piece with a click of its own (a meter's zero screw turned
        // down, GPU e2e 2026-12-04): its slide, offered first, took every click, so the screw
        // could never be turned down.
        const click = this.deps.interaction.ownClickAction(id);
        if (click) this.deps.interaction.perform(id, click.id);
        else stations.slideByHand(id, slide.id, drag.last);
      }
      // Slid and let go near a graduation of its scale: it settles on it (a notch, a click).
      if (
        drag.taken &&
        slide.notch !== undefined &&
        !slide.arc &&
        state.session.phase === 'playing'
      ) {
        const mark = snapToNotch(drag.last, slide.notch, slide.range);
        if (mark !== drag.last && stations.slideByHand(id, slide.id, mark)) {
          this.line(drag);
          const { origin, axis } = this;
          this.deps.events.publish('HandleSnapped', {
            entityId: id,
            handleId: slide.id,
            position: [
              origin[0] + axis[0] * mark,
              origin[1] + axis[1] * mark,
              origin[2] + axis[2] * mark,
            ],
          });
        }
      }
      stations.letGo(id, slide.id);
      this.tell();
      return;
    }
    this.view();
    const wanted = input.grip
      ? drag.value + this.byHand(drag, input.grip, dt)
      : this.byView(drag, slide);
    if (wanted === null) return;
    const value = clamp(wanted, slide.range[0], slide.range[1]);
    const speed = slide.arc ? null : strikeSpeed(drag, drag.value, wanted, value, slide.range, dt);
    drag.value = value;
    if (input.grip) {
      // The mouse goes on from here too (as in `update`).
      const along = this.along(slide);
      if (along !== null) drag.offset = value - along;
      drag.fine = false;
    }
    if (speed !== null && speed >= HANDLE_HIT_SOFT) {
      this.line(drag);
      this.struck(drag, value, speed);
    }
    if (value !== drag.last && stations.slideByHand(id, slide.id, value)) {
      drag.last = value;
      drag.taken = true;
    }
  }

  /** The value the view takes a slide held to (not yet inside its range), or null: it cannot tell. */
  private byView(drag: Drag, slide: HandSlide): number | null {
    let along = this.along(slide);
    if (along === null) return null;
    // An angle about a pivot goes on past ±180° from where it was (no wrap round to the far end).
    if (slide.arc) along += 360 * Math.round((drag.value - drag.offset - along) / 360);
    // Fine adjust while Shift is held (a line, not a swing): taken up or let go mid-drag, the part
    // goes on from where it is, without a jump.
    const fine = !slide.arc && slide.id !== 'draw' && this.deps.input.isHeld('run');
    if (fine !== drag.fine) {
      drag.fine = fine;
      if (fine) {
        drag.fineBase = drag.value;
        drag.fineAlong = along;
      } else {
        drag.offset = drag.value - along;
      }
    }
    return fine ? drag.fineBase + (along - drag.fineAlong) * FINE_ADJUST : along + drag.offset;
  }

  /**
   * How far (its units) a closed hand moves the part this frame: the hand's movement along the track
   * as the player sees it there (a swing: along its arc).
   */
  private byHand(drag: Drag, grip: { x: number; y: number }, dt: number): number {
    const { handle, value } = drag;
    const [low, high] = handle.range;
    // A step along the track, inside it, seen from the eye: how far right and down it goes.
    const step = (value > (low + high) / 2 ? -1 : 1) * (high - low) * 1e-3;
    this.trackPoint(drag, value);
    const from = this.seen(this.from);
    this.trackPoint(drag, value + step);
    const to = this.seen(this.to);
    if (!from || !to || dt <= 0) return 0;
    let x = this.to[0] - this.from[0];
    let y = this.to[1] - this.from[1];
    const length = Math.hypot(this.to[2] - this.from[2], x * this.from[2], y * this.from[2]);
    const across = Math.hypot(x, y) * this.from[2];
    if (across < END_ON * length || across === 0) {
      x = 0;
      y = this.to[2] > this.from[2] ? -1 : 1;
    }
    const way = ((grip.x * x + grip.y * y) / Math.hypot(x, y)) * Math.sign(step);
    const all = (high - low) / HAND_SPAN;
    const notch = isSlide(handle) ? handle.notch : undefined;
    const slow = notch === undefined ? HAND_SLOW : Math.min(HAND_SLOW, notch / HAND_NOTCH / all);
    return way * all * clamp(Math.hypot(grip.x, grip.y) / dt / HAND_QUICK, slow, 1);
  }

  /** Where `point` is seen: right and down of the view's middle (tangents) and how deep (m), or false. */
  private seen(out: Vec3): boolean {
    const { eye, dir, point } = this;
    for (let i = 0; i < 3; i++) out[i] = (point[i] ?? 0) - (eye[i] ?? 0);
    const depth = dot(out, dir);
    const level = Math.hypot(dir[0], dir[2]);
    if (depth < 0.05 || level < 1e-6) return false;
    const right = (out[2] * dir[0] - out[0] * dir[2]) / level;
    const up = out[1] * level - ((out[0] * dir[0] + out[2] * dir[2]) / level) * dir[1];
    out[0] = right / depth;
    out[1] = -up / depth;
    out[2] = depth;
    return true;
  }

  /** A part's point at value `v` of its track (world, into `point`). */
  private trackPoint(aimed: Aimed, v: number): void {
    if (isSlide(aimed.handle)) {
      this.slidePoint(aimed.handle, v);
      return;
    }
    this.line(aimed);
    for (let i = 0; i < 3; i++) this.point[i] = (this.origin[i] ?? 0) + (this.axis[i] ?? 0) * v;
  }

  /**
   * Where the view points along a slide: the nearest point of a line, or for a swing the angle (°)
   * from straight down of where the view meets its plane; null when it cannot tell.
   */
  private along(slide: HandSlide): number | null {
    if (!slide.arc) return valueNearestRay(slide.origin, slide.axis, this.eye, this.dir);
    // The swing plane holds the horizontal axis and the vertical: its normal is axis × up.
    const [ax, , az] = slide.axis;
    this.normal[0] = -az;
    this.normal[1] = 0;
    this.normal[2] = ax;
    const denom = dot(this.dir, this.normal);
    if (Math.abs(denom) < 1e-6) return null;
    for (let i = 0; i < 3; i++) this.point[i] = (slide.origin[i] ?? 0) - (this.eye[i] ?? 0);
    const s = dot(this.point, this.normal) / denom;
    if (s < 0) return null;
    const dx = this.eye[0] + this.dir[0] * s - slide.origin[0];
    const dy = this.eye[1] + this.dir[1] * s - slide.origin[1];
    const dz = this.eye[2] + this.dir[2] * s - slide.origin[2];
    return (Math.atan2(dx * ax + dz * az, -dy) * 180) / Math.PI;
  }

  /** A slide's point at value `v` (world, into `point`). */
  private slidePoint(slide: HandSlide, v: number): void {
    if (!slide.arc) {
      for (let i = 0; i < 3; i++) this.point[i] = (slide.origin[i] ?? 0) + (slide.axis[i] ?? 0) * v;
      return;
    }
    const a = (v * Math.PI) / 180;
    const out = slide.arcRadius * Math.sin(a);
    this.point[0] = slide.origin[0] + slide.axis[0] * out;
    this.point[1] = slide.origin[1] - slide.arcRadius * Math.cos(a);
    this.point[2] = slide.origin[2] + slide.axis[2] * out;
  }

  /** The fitted piece's slide the view passes nearest to, within reach and its radius. */
  private aimSlide(entity: WorldEntity, slides: readonly HandSlide[]): Aimed | null {
    this.view(true);
    let best: Aimed | null = null;
    let nearest = this.deps.reach;
    for (const slide of slides) {
      this.slidePoint(slide, this.deps.stations.slideValue(entity.id, slide.id));
      for (let i = 0; i < 3; i++) this.point[i] = (this.point[i] ?? 0) - (this.eye[i] ?? 0);
      const s = dot(this.point, this.dir);
      if (s < 0 || s > nearest) continue;
      const off = Math.hypot(
        this.point[0] - this.dir[0] * s,
        this.point[1] - this.dir[1] * s,
        this.point[2] - this.dir[2] * s,
      );
      if (off > slide.radius) continue;
      nearest = s;
      best = { entity, handle: slide };
    }
    return best;
  }

  // ---- end Phase N2 engine --------------------------------------------------------------------

  /** The part's value where it is drawn now. */
  private current(handle: BenchHandle, view: BenchView): number {
    const value =
      handle.parameter !== undefined
        ? view.pose.parameters[handle.parameter]
        : view.pose.sample[handle.variable ?? ''];
    return value !== undefined && Number.isFinite(value) ? value : handle.range[0];
  }

  private apply(drag: Drag, view: BenchView, value: number): void {
    const { handle, entity } = drag;
    const stations = this.deps.stations;
    if (handle.variable !== undefined) {
      stations.placeByHand(entity.id, 'variable', handle.variable, value);
      return;
    }
    const parameter = handle.parameter ?? '';
    const definition = view.definition.parameters.find((p) => p.id === parameter);
    if (!definition) return;
    const setting = nearestSetting(definition, value);
    if (setting === drag.last) return;
    drag.last = setting;
    this.deps.events.publish('ExperimentCommand', {
      stationId: entity.id,
      command: 'set',
      parameter,
      value: setting,
    });
    if (view.session.parameters[parameter] === setting) {
      stations.placeByHand(entity.id, 'parameter', parameter, setting);
    }
  }

  /** The part the view passes nearest to on the apparatus focused, within reach and its radius. */
  private aim(): Aimed | null {
    const { focused, heldId } = this.deps.interaction;
    if (heldId !== null) return null;
    const entity = focused ? this.deps.world.entity(focused.id) : undefined;
    const slides = entity && !entity.item.bench ? this.deps.stations.handSlides(entity.id) : null;
    if (entity && slides) return this.aimSlide(entity, slides);
    const handles = entity?.item.bench?.handles;
    const view = entity && handles ? this.benchView(entity.id) : null;
    if (!entity || !handles || !view) return null;
    this.view(true);
    let best: Aimed | null = null;
    let nearest = this.deps.reach;
    for (const handle of handles) {
      this.line({ entity, handle });
      const v = this.current(handle, view);
      for (let i = 0; i < 3; i++) {
        this.point[i] = (this.origin[i] ?? 0) + (this.axis[i] ?? 0) * v - (this.eye[i] ?? 0);
      }
      const s = dot(this.point, this.dir);
      if (s < 0 || s > nearest) continue;
      const off = Math.hypot(
        this.point[0] - this.dir[0] * s,
        this.point[1] - this.dir[1] * s,
        this.point[2] - this.dir[2] * s,
      );
      if (off > handle.radius) continue;
      nearest = s;
      best = { entity, handle };
    }
    return best;
  }

  private benchView(entityId: string): BenchView | null {
    const view = this.deps.stations.view(entityId);
    return view?.kind === 'bench' ? view : null;
  }

  /**
   * The eye and the view's direction now. A part being dragged goes by the view itself: bent to what
   * lies beside it (`near`), with the camera on, the view would follow the part it moves.
   */
  private view(near = false): void {
    // The eye's view, or the mouse's ray through the assembly view (Phase N8a).
    aimRay(this.deps.state, this.eye, this.dir, near);
  }

  /** The part's track in the world: `origin` and `axis`, from the rig's frame. */
  private line({ entity, handle }: Aimed): void {
    if (isSlide(handle)) {
      for (let i = 0; i < 3; i++) this.origin[i] = handle.origin[i] ?? 0;
      for (let i = 0; i < 3; i++) this.axis[i] = handle.axis[i] ?? 0;
      return;
    }
    const { position, rotation } = entity.pose;
    const top = entity.item.bench?.top ?? [0, 0, 0];
    const local: Vec3 = [
      top[0] + handle.origin[0],
      top[1] - entity.item.visual.size[1] / 2 + handle.origin[1],
      top[2] + handle.origin[2],
    ];
    rotate(rotation, local, this.origin);
    for (let i = 0; i < 3; i++) this.origin[i] = (this.origin[i] ?? 0) + (position[i] ?? 0);
    rotate(rotation, handle.axis, this.axis);
  }
}
