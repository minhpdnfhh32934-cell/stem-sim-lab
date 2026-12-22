import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../content';
import type { GameEvents } from '../../game/GameEvents';
import { bootTestGame } from '../../game/testing';
import type { WorldEntity } from '../../world/World';

describe('coming-soon-portal interaction (Phase N11, 2026-12-13)', () => {
  it('shows a localized HUD notice on E in English and Vietnamese and opens nothing', async () => {
    const { game } = await bootTestGame({ content: structuredClone(bundledContent) });
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');

    const notices: GameEvents['ComingSoonNotice'][] = [];
    let wallOpened = false;
    game.events.subscribe('ComingSoonNotice', (e) => notices.push(e));
    game.events.subscribe('WallScreenOpened', () => {
      wallOpened = true;
    });

    const item = game.content.items.get('coming-soon-portal');
    const entity: WorldEntity = {
      id: 'physics-lab/portal-dynamics',
      roomId: 'physics-lab',
      item,
      pose: { position: [9, 1.475, -1.94], rotation: [0, 0, 0, 1] },
      params: { topic: 'dynamics' },
    };
    game.world.spawn(entity);

    const action = game.interaction.primaryAction(entity.id);
    expect(action?.id).toBe('coming-soon');
    expect(action?.label).toBe('Coming soon');

    expect(game.interaction.perform(entity.id, 'coming-soon')).toBe(true);
    expect(notices.at(-1)).toEqual({
      entityId: entity.id,
      topicId: 'dynamics',
      text: 'The Dynamics room is being prepared — Coming soon',
    });

    // Switch to Vietnamese and press E again: exact diacritics, nothing opens.
    game.setLanguage('vi');
    expect(game.interaction.primaryAction(entity.id)?.label).toBe('Sắp ra mắt');
    expect(game.interaction.perform(entity.id, 'coming-soon')).toBe(true);
    expect(notices.at(-1)).toEqual({
      entityId: entity.id,
      topicId: 'dynamics',
      text: 'Phòng Động lực học đang được chuẩn bị — Sắp ra mắt',
    });
    expect(wallOpened).toBe(false);
    expect(game.state.session.workspace ?? null).toBeNull();
    expect(game.state.session.conversation ?? null).toBeNull();
    expect(game.tablet.open).toBe(false);

    game.world.despawn(entity.id);
    expect(game.interaction.primaryAction(entity.id)).toBeNull();
    game.dispose();
  }, 30_000);
});
