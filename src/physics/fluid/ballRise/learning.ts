import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';
import { L } from '@/physics/common/scene-helpers';

export const BALL_RISE_CHALLENGE: Challenge = {
  id: 'ballRise.threeTenths',
  topic: 'ballRise',
  title: L('Nổi chậm lại', 'Rise more slowly'),
  task: L(
    'Thêm vật dằn vào bóng để tốc độ giới hạn khoảng 0,3 m/s (sai lệch tối đa 0,1 m/s).',
    'Add ballast to the ball until its terminal speed is about 0.3 m/s (within 0.1 m/s).',
  ),
  controls: ['m'],
  start: { m: 0.05, H: 1 },
  goal: { answer: 'terminal_speed', kind: 'target', value: 0.3, tol: 0.1 },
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
