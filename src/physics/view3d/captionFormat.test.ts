import { describe, expect, it } from 'vitest';
import { translate } from '@/app/i18n';
import { formatEnlargementFactor } from './captionFormat';

const VIEWS = import.meta.glob<string>('/src/physics/**/*3DView.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const THROW_VIEW =
  Object.entries(VIEWS).find(([file]) => file.endsWith('/Throw3DView.tsx'))?.[1] ?? '';
const FLUID_VIEW =
  Object.entries(VIEWS).find(([file]) => file.endsWith('/FluidFall3DView.tsx'))?.[1] ?? '';
const TIMING_VIEW =
  Object.entries(VIEWS).find(([file]) => file.endsWith('/Timing3DView.tsx'))?.[1] ?? '';

describe('physics 3D captions', () => {
  it('rounds enlargement factors to one decimal below ten and whole values from ten up', () => {
    expect(formatEnlargementFactor('vi', 25.255)).toBe('25');
    expect(formatEnlargementFactor('en', 9.94)).toBe('9.9');
    expect(formatEnlargementFactor('vi', 9.96)).toBe('10');
    expect(formatEnlargementFactor('en', 1.26)).toBe('1.3');
  });

  it('keeps collapsed summaries short in both locales', () => {
    for (const locale of ['vi', 'en'] as const) {
      for (const key of ['sim3d.captionSummary.general', 'sim3d.captionSummary.place'] as const) {
        expect(translate(locale, key).length).toBeLessThanOrEqual(60);
      }
    }
  });

  it('gives every physics 3D view that has a caption a collapsed summary', () => {
    const views = Object.entries(VIEWS).filter(([, source]) => source.includes('caption={'));
    expect(views.length).toBeGreaterThan(0);
    for (const [file, source] of views) expect(source, file).toContain('captionSummary=');
  });

  it('does not draw a second time chip over the stage HUD', () => {
    expect(FLUID_VIEW).not.toContain('t = ${fmtQty');
    const chipStart = TIMING_VIEW.indexOf('const chips = gate');
    const chipEnd = TIMING_VIEW.indexOf('return (', chipStart);
    expect(TIMING_VIEW.slice(chipStart, chipEnd)).not.toContain('t = ');
    expect(THROW_VIEW).not.toMatch(/className="chem-chip[^"]*"[^>]*>\s*t\s*=/);
  });
});
