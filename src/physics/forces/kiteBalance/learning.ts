import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';
import { L } from '@/physics/common/scene-helpers';

export const KITE_BALANCE_CHALLENGE: Challenge = {
  id: 'kiteBalance.doubleLift',
  topic: 'kiteBalance',
  title: L('Lực nâng gấp đôi trọng lượng', 'Lift twice the weight'),
  task: L(
    'Chỉnh lực căng để lực nâng bằng hai lần trọng lượng, sai lệch không quá 5%.',
    'Adjust the tension until lift is twice the weight, within 5%.',
  ),
  controls: ['T'],
  start: { m: 0.3, T: 10, theta: (50 * Math.PI) / 180 },
  goal: { answer: 'lift_weight_ratio', kind: 'target', value: 2, tol: 0.1 },
  hint: L(
    'Với góc dây cố định, phần lực nâng vượt trọng lượng là T sin θ. Hãy tìm lực căng làm phần đó bằng trọng lượng.',
    'At a fixed string angle, lift above weight is T sin θ. Find the tension that makes this excess equal the weight.',
  ),
};

export const KITE_BALANCE_POE: Poe = {
  id: 'kiteBalance.mass',
  topic: 'kiteBalance',
  param: 'm',
  factor: 2,
  answer: 'drag',
  question: L(
    'Nếu diều nặng gấp đôi mà lực căng và góc dây vẫn như cũ, lực cản của gió tăng, giảm hay không đổi?',
    'If the kite is twice as heavy but the tension and the string angle stay the same, does the drag of the wind go up, go down or stay the same?',
  ),
  choices: [
    { kind: 'direction', dir: 'up' },
    { kind: 'direction', dir: 'down' },
    { kind: 'direction', dir: 'same' },
  ],
  start: { m: 0.3, T: 10, theta: (50 * Math.PI) / 180 },
};
