import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';
import { L } from '@/physics/common/scene-helpers';

export const BALL_RISE_CHALLENGE: Challenge = {
  id: 'ballRise.belowFourTenths',
  topic: 'ballRise',
  title: L('Nổi chậm lại', 'Rise more slowly'),
  task: L(
    'Thêm vật dằn vào bóng để tốc độ giới hạn nhỏ hơn 0,4 m/s (bóng vẫn nổi lên).',
    'Add ballast to the ball until its terminal speed is below 0.4 m/s (it still rises).',
  ),
  controls: ['m'],
  start: { m: 0.05, H: 1 },
  // From just above 0 up to 0.4 m/s: the heaviest ball of the slider still rises at 0.08 m/s.
  goal: { answer: 'terminal_speed', kind: 'target', value: 0.2, tol: 0.2 },
  hint: L(
    'Bóng nặng hơn thì phần lực đẩy còn dư nhỏ hơn, nên lực cản cân bằng với nó ở tốc độ thấp hơn.',
    'A heavier ball leaves less upthrust over, so the drag balances it at a lower speed.',
  ),
};

export const BALL_RISE_POE: Poe = {
  id: 'ballRise.mass',
  topic: 'ballRise',
  param: 'm',
  factor: 2,
  answer: 'terminal_speed',
  question: L(
    'Nếu quả bóng nặng gấp đôi (cùng cỡ, vẫn nổi), tốc độ giới hạn tăng, giảm hay không đổi?',
    'If the ball is twice as heavy (same size, still floating up), does its terminal speed go up, go down or stay the same?',
  ),
  choices: [
    { kind: 'direction', dir: 'up' },
    { kind: 'direction', dir: 'down' },
    { kind: 'direction', dir: 'same' },
  ],
  start: { m: 0.05, H: 1 },
};
