import type { LocalizedText } from '@/core/data/dataset';
import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';

const L = (vi: string, en: string): LocalizedText => ({ vi, en });

export const AIR_TRACK_CHALLENGE: Challenge = {
  id: 'airTrack.half',
  topic: 'airTrack',
  title: L('Còn đúng một nửa động năng', 'Exactly half the kinetic energy left'),
  task: L(
    'Chọn khối lượng hai xe để khi dính vào nhau, hệ còn đúng một nửa động năng.',
    'Choose the masses of the two gliders so that, stuck together, they keep exactly half of the kinetic energy.',
  ),
  controls: ['m1', 'm2'],
  goal: { answer: 'K_kept', kind: 'target', value: 0.5, tol: 0.01 },
  hint: L(
    'Tổng động lượng không đổi. Khối lượng chuyển động tăng lên bao nhiêu lần thì tốc độ và động năng giảm bấy nhiêu lần?',
    'The total momentum does not change. If the moving mass grows some number of times, how much do the speed and the kinetic energy drop?',
  ),
};

export const AIR_TRACK_POE: Poe = {
  id: 'airTrack.m2',
  topic: 'airTrack',
  param: 'm2',
  factor: 2,
  answer: 'p_total_after',
  question: L(
    'Xe 2 nặng gấp đôi, xe 1 lao vào như cũ và dính: tổng động lượng sau va chạm tăng, giảm hay không đổi?',
    'Glider 2 is twice as heavy; glider 1 runs in as before and sticks to it: does the total momentum after the collision go up, go down or stay the same?',
  ),
  choices: [
    { kind: 'direction', dir: 'up' },
    { kind: 'direction', dir: 'down' },
    { kind: 'direction', dir: 'same' },
  ],
};
