import { Disposables, type EventBus } from '../../core/EventBus';
import type { Texts } from '../../core/i18n';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { GameState } from '../../game/GameState';
import type { WorldEntity } from '../../world/World';
import type { InteractionAction } from '../interaction/InteractionSystem';
import type { ItemDefinition } from '../item';
import type { InputState } from '../player/InputState';

/** What a piece's inspect window says (Phase N8a), in the current language. */
export interface InspectInfo {
  readonly name: string;
  /** Its description, when it has no `info` (then the only text). */
  readonly description: string;
  readonly what: string;
  readonly does: string;
  readonly use: string;
  readonly specs: readonly { readonly label: string; readonly value: string }[];
}

export interface InspectStock {
  inspectableSlot(targetId: string):
    | {
        readonly item: ItemDefinition;
        readonly pieces: readonly {
          readonly placement: { readonly params: Readonly<Record<string, unknown>> };
        }[];
      }
    | undefined;
}

export interface InspectSystemDeps {
  state: GameState;
  events: EventBus<GameEvents>;
  input: InputState;
  texts: Texts;
  interaction: {
    readonly heldEntity: WorldEntity | null;
    setInspectOffer?(offer: (targetId: string) => InteractionAction | null): () => void;
  };
  world?: { entity(id: string): WorldEntity | undefined };
  stock?: InspectStock;
}

/** Whether a world entity has an inspect window (a station's piece, or an item with `info`). */
function isInspectableEntity(entity: WorldEntity): boolean {
  return typeof entity.params.piece === 'string' || entity.item.info !== undefined;
}

/**
 * The inspect window (Phase N8a): F (`examine`) while holding a piece, or G (`secondary`) with
 * empty hands while aiming at a piece of equipment, opens it — the piece's 3D model (the view
 * orbits it) beside what it is, what it does, how it is used and its specifications (`info`).
 * One at a time (`state.session.examine`, never saved); G, F or Esc closes it, and a held piece's
 * window also closes on letting the piece go or putting it away. The player stands still while it
 * is open; nothing in the world changes.
 */
export class InspectSystem implements GameSystem {
  readonly id = 'inspect';
  private readonly subscriptions = new Disposables();
  /** True when the open window was opened on the held piece (closes when released). */
  private fromHand = false;
  /** Set when opened via the empty-hand `secondary` action so the same press does not close it. */
  private skipClose = false;

  constructor(private readonly deps: InspectSystemDeps) {}

  /** The piece (entity id or `stock:<key>` slot id) whose window is open, or null. */
  get current(): string | null {
    return this.deps.state.session.examine ?? null;
  }

  init(): void {
    const { events, interaction, texts } = this.deps;
    const s = this.subscriptions;
    s.add(events.subscribe('SceneLoading', () => this.close()));
    s.add(
      events.subscribe('ObjectReleased', ({ entityId }) => {
        if (this.fromHand && entityId === this.current) this.close();
      }),
    );
    s.add(
      events.subscribe('ObjectGrabbed', () => {
        if (!this.fromHand && this.current !== null) this.close();
      }),
    );
    s.add(
      events.subscribe('EntityDespawned', ({ entityId }) => {
        if (entityId === this.current) this.close();
      }),
    );
    s.add(
      events.subscribe('StockChanged', () => {
        const open = this.current;
        if (!this.fromHand && open !== null && !this.canInspect(open)) this.close();
      }),
    );
    if (interaction.setInspectOffer) {
      let target = '';
      const action: InteractionAction = {
        id: 'examine',
        get label() {
          return texts.ui('action.view3d', 'View 3D model');
        },
        extra: true,
        isAvailable: () => true,
        perform: () => {
          if (this.open(target)) this.skipClose = true;
        },
      };
      s.add(
        interaction.setInspectOffer((targetId) => {
          if (!this.canInspect(targetId)) return null;
          target = targetId;
          return action;
        }),
      );
    }
  }

  update(): void {
    const { input, interaction, state } = this.deps;
    const skipClose = this.skipClose;
    this.skipClose = false;
    const open = this.current;
    if (open) {
      if (this.fromHand && interaction.heldEntity?.id !== open) {
        this.close();
        return;
      }
      if (!this.fromHand && !this.canInspect(open)) {
        this.close();
        return;
      }
      if (!skipClose && (input.wasPressed('examine') || input.wasPressed('secondary'))) {
        this.close();
      }
      return;
    }
    if (input.wasPressed('examine') && state.session.phase === 'playing' && !state.session.paused) {
      this.open();
    }
  }

  /** Whether `targetId` (entity or stock slot) has an inspect window now. */
  canInspect(targetId: string): boolean {
    return this.itemFor(targetId) !== null;
  }

  /**
   * Whether the window can open now: with `targetId`, for that target; without it, whether F would
   * open the window for the held piece.
   */
  canOpen(targetId?: string): boolean {
    if (targetId !== undefined) return this.canInspect(targetId);
    const held = this.deps.interaction.heldEntity;
    return held !== null && isInspectableEntity(held);
  }

  /**
   * Opens the window on `targetId` (or the held piece when omitted); false when it cannot be
   * inspected.
   */
  open(targetId?: string): boolean {
    const id = targetId ?? this.deps.interaction.heldEntity?.id;
    if (!id || !this.canInspect(id)) return false;
    if (this.current === id) return true;
    this.close();
    this.fromHand = this.deps.interaction.heldEntity?.id === id;
    this.deps.state.session.examine = id;
    this.deps.events.publish('InspectOpened', { entityId: id });
    return true;
  }

  /** Closes the window; false if none was open. */
  close(): boolean {
    const open = this.current;
    if (!open) return false;
    this.fromHand = false;
    this.deps.state.session.examine = null;
    this.deps.events.publish('InspectClosed', { entityId: open });
    return true;
  }

  /** The open window's item definition (held, placed, or in stock), or null. */
  item(): ItemDefinition | null {
    const open = this.current;
    return open ? this.itemFor(open) : null;
  }

  /** What the open window says, in the current language, or null. Made when asked. */
  info(): InspectInfo | null {
    const item = this.item();
    if (!item) return null;
    const { texts } = this.deps;
    const info = item.info;
    return {
      name: texts.of(item, 'displayName'),
      description: texts.of(item, 'description'),
      what: info ? texts.of(info, 'what') : '',
      does: info ? texts.of(info, 'does') : '',
      use: info ? texts.of(info, 'use') : '',
      specs: (info?.specs ?? []).map((spec) => ({
        label: texts.of(spec, 'label'),
        value: texts.of(spec, 'value'),
      })),
    };
  }

  dispose(): void {
    this.subscriptions.dispose();
    this.fromHand = false;
    this.skipClose = false;
    this.deps.state.session.examine = null;
  }

  private itemFor(targetId: string): ItemDefinition | null {
    const held = this.deps.interaction.heldEntity;
    if (held?.id === targetId) return isInspectableEntity(held) ? held.item : null;
    const entity = this.deps.world?.entity(targetId);
    if (entity) return isInspectableEntity(entity) ? entity.item : null;
    const slot = this.deps.stock?.inspectableSlot(targetId);
    if (
      slot &&
      (slot.item.info !== undefined ||
        slot.pieces.some((p) => typeof p.placement.params.piece === 'string'))
    ) {
      return slot.item;
    }
    return null;
  }
}
