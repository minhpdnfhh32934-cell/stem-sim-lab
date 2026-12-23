import type { EventBus } from '../../core/EventBus';
import type { Texts } from '../../core/i18n';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { GameState } from '../../game/GameState';
import type { World, WorldEntity } from '../../world/World';
import type { StationSystem, StationView } from '../experiment/StationSystem';
import type { InputState } from '../player/InputState';
import {
  isTablet,
  readableNow,
  simulatedParameters,
  TABLET_LINK_M,
  TABLET_REACH_M,
  type TabletTab,
  tabEnabled,
} from './tabletRules';

/** How often (s) a held tablet checks that its station is still there and within its link. */
const LINK_CHECK_S = 0.5;

export interface TabletSystemDeps {
  state: GameState;
  input: InputState;
  events: EventBus<GameEvents>;
  world: Pick<World, 'allEntities' | 'entity' | 'activeRooms'>;
  /**
   * The stations: what they show (`view`) and the one rule authority for a simulated setting
   * (`simulate`: the station's own validation, at a desk or on an apparatus assembled by hand).
   */
  stations: Pick<StationSystem, 'view' | 'simulate' | 'readResults'>;
  /** The player's hands (the interaction system). */
  hands: { readonly heldEntity: WorldEntity | null; setDown(): boolean };
  /** Whether what is aimed at takes the held object (E then uses it there, as for anything held). */
  aimTakesHeld(): boolean;
  texts: Texts;
  /** Whether an experiment is parked (`planned`): never connectable on the tablet. */
  isPlanned?: (experimentId: string) => boolean;
}

/**
 * The lab tablets (Phase N2, `docs/phase-n2-design.md` §2.3): an item taken from its dock and held
 * like any other; held, E (touch Use) opens its panel instead of setting it down, G sets it down,
 * Q puts it in the bag. It connects to a station within reach that has something to read and
 * shows that station's runs, guide and simulated settings; a station assembled by hand only once
 * an instrument that reads it is fitted (Q1). It only reads: the one change it asks for is a
 * simulated setting (D6), to one of the model's presets, through the station's own validation
 * (`StationSystem.simulate`). Each tablet keeps its own connection.
 */
export class TabletSystem implements GameSystem {
  readonly id = 'tablet';
  /** Whether the held tablet's panel is open (the hands wait meanwhile). */
  open = false;
  /** The station each tablet is connected to, by tablet entity id. */
  private readonly links = new Map<string, string>();
  /** The run whose results were last read on a tablet, by station (`resultsShown`). */
  private readonly read = new Map<string, string>();
  private linkClock = 0;

  constructor(private readonly deps: TabletSystemDeps) {}

  /** The tablet in the hands, or null. */
  get holding(): WorldEntity | null {
    const held = this.deps.hands.heldEntity;
    return held && isTablet(held.item) ? held : null;
  }

  /** The station the held tablet is connected to (its id), or null. */
  get connectedId(): string | null {
    const tablet = this.holding;
    return tablet ? (this.links.get(tablet.id) ?? null) : null;
  }

  /** The connected station as it is now, or null. */
  connected(): StationView | null {
    const id = this.connectedId;
    return id === null ? null : this.deps.stations.view(id);
  }

  /**
   * The stations within reach of the held tablet that have something to read and their
   * instruments there, nearest first; empty without a tablet in the hands.
   */
  reachable(): StationView[] {
    const tablet = this.holding;
    if (!tablet) return [];
    const found: { view: StationView; distance: number }[] = [];
    for (const entity of this.deps.world.allEntities()) {
      if (!this.inActiveRooms(entity.roomId)) continue;
      const distance = this.distance(tablet, entity);
      if (distance > TABLET_REACH_M) continue;
      const view = this.deps.stations.view(entity.id);
      if (view && !this.deps.isPlanned?.(view.definition.id) && this.readable(view)) {
        found.push({ view, distance });
      }
    }
    return found.sort((a, b) => a.distance - b.distance).map((f) => f.view);
  }

  /** Connects the held tablet to station `stationId`; why not, or null. */
  connect(stationId: string): string | null {
    const { texts } = this.deps;
    const tablet = this.holding;
    if (!tablet) return texts.ui('tablet.notHeld', 'Take a tablet in your hands first.');
    const view = this.deps.stations.view(stationId);
    const entity = this.deps.world.entity(stationId);
    if (view && this.deps.isPlanned?.(view.definition.id)) {
      return texts.ui('station.comingSoon', 'This experiment is coming soon.');
    }
    if (!view || !entity || !this.readable(view)) {
      return texts.ui('tablet.nothingToRead', 'This apparatus has nothing for the tablet to read.');
    }
    if (this.distance(tablet, entity) > TABLET_REACH_M) {
      return texts.ui('tablet.outOfReach', 'Too far: bring the tablet within {m} m of it.', {
        m: TABLET_REACH_M,
      });
    }
    if (this.links.get(tablet.id) === stationId) return null;
    this.links.set(tablet.id, stationId);
    this.deps.events.publish('TabletConnected', { tabletId: tablet.id, stationId });
    return null;
  }

  /** Disconnects the held tablet. */
  disconnect(): void {
    const tablet = this.holding;
    if (tablet) this.unlink(tablet.id);
  }

  /** Whether a tab of the held tablet's panel can be opened now. */
  tabEnabled(tab: TabletTab): boolean {
    return tabEnabled(tab, this.connected());
  }

  /**
   * Sets a simulated setting of the connected station (D6) to `value`, one of its presets — the
   * station decides (`StationSystem.simulate`: its rules, the one way a simulated setting is set,
   * at a desk or on an apparatus assembled by hand). Why not, or null.
   */
  setSimulated(parameter: string, value: number): string | null {
    const { texts, stations, events } = this.deps;
    const view = this.connected();
    if (!view) return texts.ui('tablet.notConnected', 'Connect the tablet to an apparatus first.');
    const p = simulatedParameters(view.definition).find((s) => s.id === parameter);
    if (!p) return texts.ui('tablet.notSimulated', 'The tablet does not set that.');
    if (!p.presets.some((preset) => preset.value === value)) {
      return texts.ui('tablet.notOffered', 'Choose one of the values offered.');
    }
    const reason = stations.simulate(view.id, parameter, value);
    if (reason !== null) {
      events.publish('ActionBlocked', { entityId: view.id, actionId: 'set', reason });
    }
    return reason;
  }

  /**
   * The connected station's results are on the panel's screen (its Graph or Runs tab): a completed
   * run read there counts as read, as E on the piece that shows them does (the guide's results
   * step) — once per run. False when nothing new was read.
   */
  resultsShown(): boolean {
    const view = this.connected();
    const run = view?.session.run;
    if (!view || !run || view.session.state !== 'completed') return false;
    if (this.read.get(view.id) === run.runId) return false;
    if (!this.deps.stations.readResults(view.id)) return false;
    this.read.set(view.id, run.runId);
    return true;
  }

  /** Opens the held tablet's panel; false without one. */
  openPanel(): boolean {
    const tablet = this.holding;
    if (!tablet || this.open) return false;
    this.open = true;
    this.deps.events.publish('TabletOpened', { tabletId: tablet.id });
    return true;
  }

  /** Closes the panel (Esc, its Close button, the tablet let go, a scene change). */
  close(): void {
    if (!this.open) return;
    this.open = false;
    this.deps.events.publish('TabletClosed', {});
  }

  update(dt: number): void {
    const { state, input } = this.deps;
    if (state.session.phase !== 'playing') {
      this.close();
      return;
    }
    const tablet = this.holding;
    if (!tablet) {
      this.close();
      return;
    }
    this.linkClock += dt;
    if (this.linkClock >= LINK_CHECK_S) {
      this.linkClock = 0;
      this.checkLink(tablet);
    }
    if (state.session.paused || this.open) return;
    // Held, E opens it and G sets it down — unless the aim takes it (E then uses it there).
    if (this.deps.aimTakesHeld()) return;
    if (input.wasPressed('interact')) this.openPanel();
    else if (input.wasPressed('secondary')) this.deps.hands.setDown();
  }

  dispose(): void {
    this.open = false;
    this.links.clear();
    this.read.clear();
  }

  /** Forgets every connection (a new playthrough starts). */
  clear(): void {
    this.links.clear();
    this.read.clear();
    this.close();
  }

  private readable(view: StationView): boolean {
    return readableNow(view);
  }

  /** Drops the link of a tablet whose station has gone (its scene left) or is out of its link. */
  private checkLink(tablet: WorldEntity): void {
    const stationId = this.links.get(tablet.id);
    if (stationId === undefined) return;
    const entity = this.deps.world.entity(stationId);
    const view = entity ? this.deps.stations.view(stationId) : null;
    if (!entity || !view || this.distance(tablet, entity) > TABLET_LINK_M) this.unlink(tablet.id);
  }

  private unlink(tabletId: string): void {
    if (!this.links.delete(tabletId)) return;
    this.deps.events.publish('TabletConnected', { tabletId, stationId: null });
  }

  private inActiveRooms(roomId: string): boolean {
    const rooms = this.deps.world.activeRooms;
    for (let i = 0; i < rooms.length; i++) if (rooms[i]?.id === roomId) return true;
    return false;
  }

  /** Across the floor (m), between two entities. */
  private distance(a: WorldEntity, b: WorldEntity): number {
    const [ax, , az] = a.pose.position;
    const [bx, , bz] = b.pose.position;
    return Math.hypot(ax - bx, az - bz);
  }
}
