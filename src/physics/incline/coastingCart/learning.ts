import type { LocalizedText } from '@/core/data/dataset';
import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';

const L = (vi: string, en: string): LocalizedText => ({ vi, en });

export const COASTING_CART_CHALLENGE: Challenge = {
  id: 'coastingCart.arrive2',
  topic: 'coastingCart',
  title: L('Đến vạch sau 2 s', 'Reach the line in 2 s'),
  task: L(
    'Chỉnh tốc độ ban đầu để xe đến vạch cuối sau 2 s.',
    'Set the initial speed so the cart reaches the finish line after 2 s.',
  ),
  controls: ['v0'],
  goal: { answer: 'time_end', kind: 'target', value: 2, tol: 0.05 },
  hint: L(
    'Không có lực ngang sau khi buông tay. Tốc độ không đổi, nên thời gian bằng quãng đường chia cho tốc độ.',
    'There is no horizontal force after release. Speed stays constant, so time is distance divided by speed.',
  ),
};

export const COASTING_CART_POE: Poe = {
  id: 'coastingCart.mass',
  topic: 'coastingCart',
  param: 'm',
  factor: 2,
  answer: 'time_end',
  question: L(
    'Nếu khối lượng xe tăng gấp đôi, thời gian đến vạch tăng, giảm hay không đổi?',
    'If the cart’s mass doubles, does the arrival time go up, go down or stay the same?',
  ),
  choices: [
    { kind: 'direction', dir: 'up' },
    { kind: 'direction', dir: 'down' },
    { kind: 'direction', dir: 'same' },
  ],
};
