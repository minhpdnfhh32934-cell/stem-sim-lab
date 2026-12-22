import { Disposables, type EventBus } from '../../core/EventBus';
import type { Texts } from '../../core/i18n';
import type { Vec3 } from '../../core/math';
import type { Registry } from '../../core/Registry';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { TopicDefinition } from '../../simulation/experiment';
import type { World, WorldEntity } from '../../world/World';
import type { Interactable } from '../interaction/InteractionSystem';

/** Tag identifying sealed coming-soon room portals (decor, batched, E shows notice only). */
export const COMING_SOON_TAG = 'coming-soon';

export interface ComingSoonSystemDeps {
  events: EventBus<GameEvents>;
  world: Pick<World, 'allEntities'>;
  topics: Registry<TopicDefinition>;
  texts: Texts;
  interaction: {
    register(interactable: Interactable): () => void;
  };
}

/**
 * Registers interactables for sealed coming-soon portals (`tags: ["decor", "coming-soon"]`) so
 * pressing E on one shows a calm HUD notice ("The <topic> room is being prepared — Coming soon" /
 * "Phòng <topic> đang được chuẩn bị — Sắp ra mắt") and opens nothing, while the portal itself
 * stays decor (batched by `DecorBatches`).
 */
export class ComingSoonSystem implements GameSystem {
  readonly id = 'coming-soon';
  private readonly subscriptions = new Disposables();
  private readonly releases = new Map<string, () => void>();

  constructor(private readonly deps: ComingSoonSystemDeps) {}

  init(): void {
    const { events, world } = this.deps;
    for (const entity of world.allEntities()) this.attach(entity);
    this.subscriptions.add(events.subscribe('EntitySpawned', ({ entity }) => this.attach(entity)));
    this.subscriptions.add(
      events.subscribe('EntityDespawned', ({ entityId }) => this.detach(entityId)),
    );
  }

  dispose(): void {
    this.subscriptions.dispose();
    for (const release of this.releases.values()) release();
    this.releases.clear();
  }

  private attach(entity: WorldEntity): void {
    if (!entity.item.tags.includes(COMING_SOON_TAG) || this.releases.has(entity.id)) return;
    const { topics, texts, events } = this.deps;
    const topicId = typeof entity.params.topic === 'string' ? entity.params.topic : '';
    const topicName = (): string => {
      const topic = topicId ? topics.tryGet(topicId) : undefined;
      return topic ? texts.of(topic, 'name') : texts.of(entity.item, 'displayName');
    };
    const [w, h, d] = entity.item.visual.size;
    const halfExtents: Vec3 = [w / 2, h / 2, d / 2];
    const release = this.deps.interaction.register({
      id: entity.id,
      get displayName() {
        return topicName();
      },
      center: entity.pose.position,
      halfExtents,
      rotation: entity.pose.rotation,
      actions: [
        {
          id: 'coming-soon',
          get label() {
            return texts.ui('status.comingSoon', 'Coming soon');
          },
          isAvailable: () => true,
          perform: () => {
            const text = texts.ui(
              'portal.comingSoon',
              'The {topic} room is being prepared — Coming soon',
              { topic: topicName() },
            );
            events.publish('ComingSoonNotice', { entityId: entity.id, topicId, text });
          },
        },
      ],
    });
    this.releases.set(entity.id, release);
  }

  private detach(entityId: string): void {
    const release = this.releases.get(entityId);
    if (!release) return;
    release();
    this.releases.delete(entityId);
  }
}
