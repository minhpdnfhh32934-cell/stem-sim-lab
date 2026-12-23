import type { LocalizedText } from '@/core/data/dataset';
import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';

const L = (vi: string, en: string): LocalizedText => ({ vi, en });

export const BAG_SLIDE_CHALLENGE: Challenge = {
  id: 'bagSlide.stopOnLine',
  topic: 'bagSlide',
  title: L('Dừng túi gần đúng vạch', 'Stop the bag close to the line'),
  task: L(
    'Chỉ chỉnh tốc độ lúc thả để túi dừng cách vạch không quá 10 cm.',
    'Change only the release speed so that the bag stops within 10 cm of the line.',
  ),
  controls: ['v0'],
  // Near enough for the slowest and the fastest push to reach it with g from 1 to 25 m/s².
  start: { L: 1.2, v0: 0 },
  goal: { answer: 'gap', kind: 'target', value: 0, tol: 0.1 },
  hint: L(
    'Tốc độ cần thiết tỉ lệ với căn bậc hai của quãng đường; thử quanh √(2μₜgL).',
    'The required speed scales with the square root of distance; try values around √(2μₖgL).',
  ),
};

export const BAG_SLIDE_POE: Poe = {
  id: 'bagSlide.doubleSpeed',
  topic: 'bagSlide',
  param: 'v0',
  factor: 2,
  answer: 'stop_distance',
  question: L(
    'Nếu tăng gấp đôi tốc độ thả, quãng đường dừng đổi theo hệ số nào?',
    'If the release speed doubles, by what factor does stopping distance change?',
  ),
  choices: [
    { kind: 'ratio', ratio: 1 },
    { kind: 'ratio', ratio: 2 },
    { kind: 'ratio', ratio: 4 },
  ],
  // The challenge's own line: a prediction run meanwhile must not move it.
  start: { v0: 1.25, L: 1.2 },
};
