import type { LocalizedText } from '@/core/data/dataset';
import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';

const L = (vi: string, en: string): LocalizedText => ({ vi, en });

export const BAG_SLIDE_CHALLENGE: Challenge = {
  id: 'bagSlide.stopOnLine',
  topic: 'bagSlide',
  title: L('Dừng túi gần đúng vạch', 'Stop the bag close to the line'),
  task: L(
    'Chỉ chỉnh tốc độ lúc thả để túi dừng trong khoảng cách mà một bước 0,05 m/s có thể làm thay đổi.',
    'Change only the release speed so the bag stops within the distance one 0.05 m/s step can change.',
  ),
  controls: ['v0'],
  goal: { answer: 'gap', kind: 'target', value: 0, tol: 0.08 },
  hint: L(
    'Tốc độ cần thiết tỉ lệ với căn bậc hai của quãng đường; thử quanh √(2μgL).',
    'The required speed scales with the square root of distance; try values around √(2μgL).',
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
};
