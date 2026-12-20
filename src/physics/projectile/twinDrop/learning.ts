import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';
import { L } from '@/physics/common/scene-helpers';

export const TWIN_DROP_CHALLENGE: Challenge = {
  id: 'twinDrop.sameLandingTime',
  topic: 'twinDrop',
  title: L('Chạm đất cùng lúc', 'Land at the same time'),
  task: L(
    'Chỉnh độ cao thả quả B để hai quả cầu chạm đất cùng lúc.',
    'Adjust sphere B’s release height so both spheres land at the same time.',
  ),
  controls: ['hB'],
  goal: { answer: 'arrival_gap', kind: 'target', value: 0, tol: 0.02 },
  hint: L(
    'Hai quả bắt đầu từ nghỉ và dùng cùng g. Hãy so sánh độ cao ban đầu của chúng.',
    'Both spheres start from rest and share the same g. Compare their starting heights.',
  ),
};

export const TWIN_DROP_POE: Poe = {
  id: 'twinDrop.mass',
  topic: 'twinDrop',
  param: 'mB',
  factor: 2,
  answer: 'tB',
  question: L(
    'Khi hai quả được thả từ cùng độ cao, nếu tăng gấp đôi khối lượng quả B thì thời gian rơi của quả B thay đổi thế nào?',
    'If both spheres are dropped from the same height, how does B’s fall time change when its mass doubles?',
  ),
  choices: [
    { kind: 'ratio', ratio: 0.5 },
    { kind: 'ratio', ratio: 1 },
    { kind: 'ratio', ratio: 2 },
  ],
  start: { hA: 8, hB: 8 },
};
