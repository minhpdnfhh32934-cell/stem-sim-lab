import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';
import { L } from '@/physics/common/scene-helpers';

export const FALL_MARKER_CHALLENGE: Challenge = {
  id: 'fallMarker.equalTimes',
  topic: 'fallMarker',
  title: L('Hai đoạn rơi mất thời gian bằng nhau', 'Make the two fall intervals take equal time'),
  task: L(
    'Kéo vạch sơn để thời gian quả tạ rơi đến vạch bằng thời gian từ vạch đến đất.',
    'Move the painted marker so the shot takes the same time to reach it as to fall from the marker to the ground.',
  ),
  controls: ['s'],
  start: { s: 4 },
  goal: { answer: 'time_gap', kind: 'target', value: 0, tol: 0.02 },
  hint: L(
    'Đoạn dưới bắt đầu khi quả tạ đã có tốc độ. Hãy thử đặt vạch sao cho hai quãng đường phù hợp với hai tốc độ khác nhau.',
    'The lower segment starts after the shot has gained speed. Try placing the marker so the two distances fit the different speeds.',
  ),
};

export const FALL_MARKER_POE: Poe = {
  id: 'fallMarker.doubleDistance',
  topic: 'fallMarker',
  param: 's',
  factor: 2,
  answer: 'tFirst',
  question: L(
    'Nếu quãng đường rơi đến vạch tăng gấp đôi, thời gian đến vạch tăng, giảm hay theo một tỉ lệ khác?',
    'If the distance fallen to the marker doubles, does the time to reach it increase, decrease, or change by another ratio?',
  ),
  choices: [
    { kind: 'ratio', ratio: 1 },
    { kind: 'ratio', ratio: Math.SQRT2 },
    { kind: 'ratio', ratio: 2 },
  ],
  start: { s: 2 },
};
