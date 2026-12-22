import { describe, expect, it } from 'vitest';
import labItems from '../../../content/items.json';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { comingSoonHeaderText } from '../comingSoonSigns';
import { DecorBatches } from '../decorBatches';
import { Palette } from '../palette';
import { COMING_SOON_PROPS } from './comingSoon';
import { expectProp } from './testing';

const SIZE = [2.6, 2.95, 0.12] as const;

describe('coming-soon-portal prop and header sign (Phase N11, 2026-12-13)', () => {
  it('builds one merged part per finish fitting 2.6 × 2.95 × 0.12 m, matte black all over, no red LED', () => {
    const parts = COMING_SOON_PROPS['coming-soon-portal'](SIZE);
    expectProp(parts, 'box', SIZE);

    const finishes = parts.map((p) => p.finish);
    // One merged mesh per finish so DecorBatches batches all six portals together.
    expect(new Set(finishes).size).toBe(finishes.length);
    // Hidden in black (lead's review 2026-12-13): black all over but a thin dim edge; no item colour.
    expect(finishes).toEqual(['blackout', 'blackout-edge', 'body']);
    expect(finishes).not.toContain('led-red');
    expect(finishes).not.toContain('glow-cyan');

    const palette = new Palette();
    const blackout = palette.finish('blackout');
    expect(`#${blackout.color.getHexString()}`).toBe('#05070a');
    expect(blackout.roughness).toBe(1);
    expect(blackout.metalness).toBe(0);
    expect(blackout.envMapIntensity).toBe(0);
    expect(blackout.transparent).toBe(false);
    const edge = palette.finish('blackout-edge');
    expect(edge.roughness).toBe(1);
    expect(edge.envMapIntensity).toBe(0);
    expect(edge.color.getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(0.3); // dim, never a bright line
    palette.dispose();
  });

  it('is defined in items.json as static decor accepted by DecorBatches', () => {
    const raw = (labItems as { id: string }[]).find((i) => i.id === 'coming-soon-portal');
    expect(raw).toBeDefined();
    const item = ItemDefinitionSchema.parse(raw);
    expect(item.visual.size).toEqual([...SIZE]);
    expect(item.visual.prop).toBe('coming-soon-portal');
    expect(item.physical.body).toBe('static');
    expect(item.tags).toContain('decor');
    expect(item.tags).toContain('coming-soon');
    expect(DecorBatches.accepts(item)).toBe(true);
  });

  it('formats the bilingual lit header text in uppercase Vietnamese and English', () => {
    expect(
      comingSoonHeaderText({
        name: 'Dynamics',
        vi: { name: 'Động lực học' },
      }),
    ).toBe('ĐỘNG LỰC HỌC · DYNAMICS — SẮP RA MẮT · COMING SOON');
    expect(
      comingSoonHeaderText({
        name: 'Oscillations and waves',
        vi: { name: 'Dao động và sóng' },
      }),
    ).toBe('DAO ĐỘNG VÀ SÓNG · OSCILLATIONS AND WAVES — SẮP RA MẮT · COMING SOON');
    expect(comingSoonHeaderText(undefined)).toBe('SẮP RA MẮT · COMING SOON');
  });
});
