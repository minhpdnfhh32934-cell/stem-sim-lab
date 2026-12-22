import { z } from 'zod';
import type { BehaviorDefinition } from '../interaction/behaviors';

/**
 * The Physics hall's wall screen (Phase N2): E on it opens its panel — the experiments by topic,
 * each one's equipment and steps, and a guide through them. It only asks (`WallScreenOpened`);
 * the panel shows, the wall screen system answers.
 */
const wallScreen: BehaviorDefinition<object> = {
  id: 'wall-screen',
  params: z.object({}),
  actionIds: () => ['open-wall-screen'],
  createActions: ({ entity, events, texts }) => [
    {
      id: 'open-wall-screen',
      get label() {
        return texts.ui('wallScreen.open', 'Use the experiment screen');
      },
      isAvailable: () => true,
      perform: () => events.publish('WallScreenOpened', { entityId: entity.id }),
    },
  ],
};

export const STORAGE_BEHAVIORS: readonly BehaviorDefinition[] = [
  wallScreen,
] as readonly BehaviorDefinition[];
