import type { LocalizedText } from '@/core/data/dataset';
import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';

const L = (vi: string, en: string): LocalizedText => ({ vi, en });

export const SPRING_LAUNCHER_CHALLENGE: Challenge = {
  id: 'springLauncher.equalSpeeds',
  topic: 'springLauncher',
  title: L('Hai xe chạy nhanh như nhau', 'Give both carts the same speed'),
  task: L(
    'Chỉnh khối lượng bệ để hai xe có tốc độ bằng nhau ngay khi lò xo hết nén.',
    'Set the launcher mass so both carts have the same speed as the spring reaches its natural length.',
  ),
  controls: ['m1'],
  goal: { answer: 'speed_gap', kind: 'target', value: 0, tol: 0.02 },
  hint: L(
    'Hai xe nhận xung lượng bằng nhau và ngược chiều. So sánh xung lượng với khối lượng mỗi xe.',
    'The carts receive equal and opposite impulses. Compare each impulse with that cart’s mass.',
  ),
};

export const SPRING_LAUNCHER_POE: Poe = {
  id: 'springLauncher.mass',
  topic: 'springLauncher',
  param: 'm1',
  factor: 2,
  answer: 'F0',
  question: L(
    'Nếu khối lượng bệ tăng gấp đôi, lực cực đại lúc thả tăng, giảm hay không đổi?',
    'If the launcher mass doubles, does the peak force at release go up, go down or stay the same?',
  ),
  choices: [
    { kind: 'direction', dir: 'up' },
    { kind: 'direction', dir: 'down' },
    { kind: 'direction', dir: 'same' },
  ],
};
