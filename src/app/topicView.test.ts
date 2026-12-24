import { describe, expect, it } from 'vitest';
import { BIO3D_LESSONS } from '@/biology/view3d/prefs';
import { lessonOf, loadScene, sceneIds } from '@/physics/registry';
import { CATALOG } from './catalog';
import { TOPICS_3D, topicView } from './topicView';

const available = new Set(
  Object.values(CATALOG)
    .flat()
    .flatMap((c) => c.topics)
    .filter((t) => t.status === 'available')
    .map((t) => t.id),
);

/** The biology kit's lesson ids that differ from their library topic's. */
const LESSON_TOPIC: Record<string, string> = { drift: 'geneticDrift', logistic: 'logisticGrowth' };

describe('library 2D / 3D marks', () => {
  it('every 3D topic is an available library topic, or a simulation of its row (#454)', () => {
    expect([...TOPICS_3D].filter((id) => !available.has(lessonOf(id)))).toEqual([]);
  });

  it('a physics scene is 3D exactly when it has a 3D view', async () => {
    const wrong: string[] = [];
    for (const id of sceneIds()) {
      const scene = await loadScene(id);
      if ((scene.view3d !== undefined) !== TOPICS_3D.has(id)) wrong.push(id);
    }
    expect(wrong).toEqual([]);
  });

  it('every lesson of the 3D kit is marked 3D', () => {
    const missing = BIO3D_LESSONS.map((l) => LESSON_TOPIC[l] ?? l).filter(
      (id) => !TOPICS_3D.has(id),
    );
    expect(missing).toEqual([]);
  });

  it('a guided lesson is marked as one, every other topic is 2D', () => {
    expect(topicView('mitosis')).toBe('3d');
    // Its own picture is 2D, a simulation of its row has a 3D view.
    expect(topicView('newtonThirdLaw')).toBe('3d');
    expect(topicView('inclinedPlane')).toBe('2d');
    expect(topicView('matterStructure')).toBe('guided');
    expect(topicView('periodicTable')).toBe('2d');
  });
});
