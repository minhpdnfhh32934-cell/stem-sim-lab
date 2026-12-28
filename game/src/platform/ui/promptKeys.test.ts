import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENGLISH } from '../../core/i18n';
import { type FakeEl, fakeDocument } from './fakeDom';
import { GuideCardView, keyChip } from './guideCardView';
import { handSigns, promptKeys, signName, worldPromptShown } from './promptKeys';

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

/** The lead's choice of 28/12/2026, to be confirmed by the user: while the hands play, the prompts name the signs. */
describe('the prompt for the hands', () => {
  it('a fist does what there is; more than one is a choice', () => {
    expect(handSigns(null, ['Assemble'], null)).toEqual([
      { sign: 'fist', label: 'Assemble', blocked: null },
    ]);
    expect(handSigns(null, ['Read the results', 'Turn up'], 'No results yet')).toEqual([
      { sign: 'fist', label: 'Read the results / Turn up', blocked: 'No results yet' },
    ]);
    expect(handSigns(null, [], null)).toEqual([]);
  });

  it('on a part that slides, and with something in hand, a press is done as the hand opens', () => {
    expect(handSigns('Bob', ['Take off'], null).map((s) => [s.sign, s.label])).toEqual([
      ['drag', 'Bob'],
      ['tap', 'Take off'],
    ]);
    expect(handSigns(null, ['Set down'], null, true)[0]?.sign).toBe('tap');
  });

  it('names the signs, on the guide card too', () => {
    expect((['fist', 'drag', 'tap'] as const).map((s) => signName(s, ENGLISH))).toEqual([
      'Fist',
      'Make a fist and drag',
      'Close, then open',
    ]);
    const chips = (hands: boolean) =>
      (['interact', 'secondary', 'click', 'drag', 'wheel', 'look'] as const).map((key) =>
        keyChip(key, { interact: 'KeyE', secondary: 'KeyG', hands }, ENGLISH),
      );
    expect(chips(false)).toEqual(['E', 'G', 'Click', 'Drag', 'Mouse wheel', 'Look']);
    expect(chips(true)).toEqual(['Fist', 'Fist', 'Fist', 'Make a fist and drag', 'Fist', 'Look']);
  });

  describe('the guide card, whose sentences name the keys,', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('says that a fist does it, only while the hands play and something is left to do', () => {
      vi.stubGlobal('document', fakeDocument());
      vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined });
      let hands = false;
      const view = new GuideCardView(
        '',
        () => ENGLISH,
        () => ({ interact: 'KeyE', secondary: 'KeyG', hands }),
      );
      const line = (done: boolean) => {
        view.show({
          ...{ n: 1, total: 2, action: 'E on the Bob: Hook on.', key: 'interact', why: null },
          ...{
            note: null,
            entityId: null,
            socket: null,
            step: null,
            id: 'a',
            kind: 'finish',
            done,
          },
        });
        const p = (view.root as unknown as FakeEl).querySelector('.guide-card-hands');
        return p?.classList.contains('hidden') ? null : p?.textContent;
      };
      expect(line(false)).toBeNull();
      hands = true;
      expect(line(false)).toBe('Where it says E, G or the left mouse button: make a fist.');
      expect(line(true)).toBeNull();
    });
  });
});
