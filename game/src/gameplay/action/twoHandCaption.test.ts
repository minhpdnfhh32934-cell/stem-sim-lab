import { describe, expect, it } from 'vitest';
import { createTexts, ENGLISH } from '../../core/i18n';
import strings from '../../content/strings.json';
import { ATTACH_KINDS } from '../../simulation/experiment';
import type { ItemDefinition } from '../item';
import { HAND_PHASES, planHands } from './twoHand';
import { twoHandCaption } from './twoHandCaption';

const item = (en: string, vi: string) =>
  ({ displayName: en, vi: { displayName: vi } }) as unknown as ItemDefinition;
const BALL = item('steel ball', 'bi thép');
const LAUNCHER = item('launcher', 'bệ phóng');
const VI = createTexts({ vi: strings.vi }, () => 'vi');

describe('the two-handed action’s caption', () => {
  it('names the steadying and the working hand, in English and Vietnamese', () => {
    const input = {
      kind: 'insert',
      phase: 'act',
      plan: planHands(1, -0.2),
      piece: BALL,
      target: LAUNCHER,
    } as const;
    expect(twoHandCaption(ENGLISH, input)).toBe(
      'Steadying the launcher with your right hand; your left hand pushes the steel ball home',
    );
    expect(twoHandCaption(VI, input)).toBe(
      'Dùng tay phải giữ chắc bệ phóng; tay trái đẩy bi thép vào cho khớp',
    );
  });

  it('says the piece is passed across first, then nothing as the hands return', () => {
    const plan = planHands(1, -0.2);
    const base = { kind: 'insert', plan, piece: BALL, target: LAUNCHER } as const;
    expect(twoHandCaption(ENGLISH, { ...base, phase: 'pass' })).toBe(
      'Passing the steel ball to your left hand',
    );
    expect(twoHandCaption(VI, { ...base, phase: 'pass' })).toBe(
      'Đang chuyển bi thép sang tay trái',
    );
    expect(twoHandCaption(ENGLISH, { ...base, phase: 'return' })).toBe('');
  });

  it.each(ATTACH_KINDS)('%s: a caption in every working phase, translated', (kind) => {
    for (const phase of HAND_PHASES) {
      if (phase === 'return') continue;
      const input = { kind, phase, plan: planHands(null, 0.3), piece: BALL, target: LAUNCHER };
      const en = twoHandCaption(ENGLISH, input);
      const vi = twoHandCaption(VI, input);
      expect(en).toContain('right hand');
      expect(vi).toContain('tay phải');
      expect(vi).not.toBe(en);
    }
  });
});
