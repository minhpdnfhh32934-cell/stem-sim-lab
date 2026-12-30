import { describe, expect, it } from 'vitest';
import { promptKeys, worldPromptShown } from './promptKeys';

const drag = { label: 'Drag the Tape measure' };
const read = { label: 'Read the results' };
const turn = { label: 'Turn the Tape measure up' };
const none = () => null;

describe('the HUD prompt’s keys', () => {
  it('with a drag on offer keeps E and the second key, and says why E is refused', () => {
    const keys = promptKeys(drag, read, turn, (a) =>
      a === read ? 'No results yet: run the experiment first.' : null,
    );
    expect(keys.map((k) => [k.key, k.label, k.blocked])).toEqual([
      ['throw', 'Drag the Tape measure', null],
      ['interact', 'Read the results', 'No results yet: run the experiment first.'],
      ['secondary', 'Turn the Tape measure up', null],
    ]);
  });

  it('without a drag: E (a click too where it clicks) and the second key, as before', () => {
    const keys = promptKeys(null, { label: 'Take', click: true }, { label: 'Inspect' }, none);
    expect(keys).toEqual([
      { key: 'interact', label: 'Take', click: true, blocked: null },
      { key: 'secondary', label: 'Inspect', click: false, blocked: null },
    ]);
  });

  it('a drag alone, or nothing', () => {
    expect(promptKeys(drag, null, null, none).map((k) => k.key)).toEqual(['throw']);
    expect(promptKeys(null, null, null, none)).toEqual([]);
  });

  it('shows G with the View 3D model label next to Grab on an aimed equipment piece', () => {
    expect(promptKeys(null, { label: 'Grab' }, { label: 'View 3D model' }, none)).toEqual([
      { key: 'interact', label: 'Grab', click: false, blocked: null },
      { key: 'secondary', label: 'View 3D model', click: false, blocked: null },
    ]);
    expect(promptKeys(null, { label: 'Nhặt' }, { label: 'Xem mô hình 3D' }, none)).toEqual([
      { key: 'interact', label: 'Nhặt', click: false, blocked: null },
      { key: 'secondary', label: 'Xem mô hình 3D', click: false, blocked: null },
    ]);
  });
});

describe('the world prompt while a piece is dragged from the assembly view’s tray', () => {
  it('is hidden during the drag, shown otherwise', () => {
    expect(worldPromptShown({ entityId: 'physics-lab/ohm-baseboard' })).toBe(false);
    expect(worldPromptShown(null)).toBe(true);
  });

  it('is hidden while an action is acted out (a two-handed fit: its caption instead)', () => {
    expect(worldPromptShown(null, { t: 0.4 })).toBe(false);
    expect(worldPromptShown(null, null)).toBe(true);
  });
});
