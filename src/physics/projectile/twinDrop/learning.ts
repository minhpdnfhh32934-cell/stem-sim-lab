import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';
import { L } from '@/physics/common/scene-helpers';

export const TWIN_DROP_CHALLENGE: Challenge = {
  id: 'twinDrop.sameLandingTime',
  topic: 'twinDrop',
  title: L('Chạm đất cùng lúc', 'Land at the same time'),
  task: L(
    'Chỉnh độ cao thả quả tạ 2 để quả tạ 1 và 2 chạm đất cùng lúc.',
    'Adjust shot 2’s release height so shot 1 and shot 2 land at the same time.',
  ),
  controls: ['h2'],
  start: { h1: 4, h2: 8 },
  goal: { answer: 'arrival_signed_gap', kind: 'target', value: 0, tol: 0.02 },
  hint: L(
    'Hai quả tạ bắt đầu từ nghỉ và dùng cùng g. Hãy so sánh độ cao ban đầu của quả tạ 1 và 2.',
    'Both shots start from rest and share the same g. Compare the release heights of shot 1 and shot 2.',
  ),
};

export const TWIN_DROP_POE: Poe = {
  id: 'twinDrop.mass',
  topic: 'twinDrop',
  param: 'm2',
  factor: 2,
  answer: 't2',
  question: L(
    'Khi hai quả tạ được thả từ cùng độ cao, nếu tăng gấp đôi khối lượng quả tạ 2 thì thời gian rơi của quả tạ 2 thay đổi thế nào?',
    'If both shots are dropped from the same height, how does shot 2’s fall time change when its mass doubles?',
  ),
  choices: [
    { kind: 'ratio', ratio: 0.5 },
    { kind: 'ratio', ratio: 1 },
    { kind: 'ratio', ratio: 2 },
  ],
  start: { h1: 8, h2: 8 },
};
