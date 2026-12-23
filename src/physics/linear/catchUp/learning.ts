import type { LocalizedText } from '@/core/data/dataset';
import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';

const L = (vi: string, en: string): LocalizedText => ({ vi, en });

export const CATCH_UP_CHALLENGE: Challenge = {
  id: 'catchUp.door6',
  topic: 'catchUp',
  title: L('Đuổi kịp ở mốc 6 m', 'Catch up at the 6 m mark'),
  task: L(
    'Robot A xuất phát muộn từ nghỉ. Chỉnh gia tốc của A để hai robot gặp nhau ở mốc 6 m.',
    'Robot A starts late from rest. Set A’s acceleration so the robots meet at the 6 m mark.',
  ),
  controls: ['a'],
  start: { vB: 1, t0: 1, a: 0.5, vmax: 1.5 },
  goal: { answer: 'catch_position', kind: 'target', value: 6, tol: 0.1 },
  hint: L(
    'Tìm lúc A đạt cùng tốc độ với B. Sau đó xem khoảng cách giữa hai robot khép lại nhanh thế nào.',
    'Find when A reaches B’s speed. Then consider how quickly the gap between the robots closes.',
  ),
};

export const CATCH_UP_POE: Poe = {
  id: 'catchUp.speeds',
  topic: 'catchUp',
  param: 'a',
  factor: 2,
  answer: 'catch_speed',
  start: { vB: 0.8, t0: 0, a: 0.5, vmax: 2 },
  question: L(
    'Xe A tăng tốc nhanh gấp đôi: tốc độ của A lúc đuổi kịp tăng, giảm hay không đổi?',
    'A accelerates twice as fast: does its speed at the catch go up, down or stay the same?',
  ),
  choices: [
    { kind: 'direction', dir: 'up' },
    { kind: 'direction', dir: 'down' },
    { kind: 'direction', dir: 'same' },
  ],
};
