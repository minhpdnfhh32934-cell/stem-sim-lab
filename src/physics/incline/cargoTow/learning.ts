import type { LocalizedText } from '@/core/data/dataset';
import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';

const L = (vi: string, en: string): LocalizedText => ({ vi, en });

export const CARGO_TOW_CHALLENGE: Challenge = {
  id: 'cargoTow.sameArrival',
  topic: 'cargoTow',
  title: L('Đến cùng lúc với xe rỗng', 'Arrive with the empty cart'),
  task: L(
    'Chỉnh lực để xe chở hàng đến vạch cùng lúc với xe rỗng chạy bằng lực mặc định của tời.',
    'Set the pull so the loaded cart reaches the line with the empty cart under the winch’s default pull.',
  ),
  controls: ['F'],
  goal: { answer: 'arrival_gap', kind: 'target', value: 0, tol: 0.05 },
  hint: L(
    'Thời gian của mỗi xe phụ thuộc vào khối lượng, lực kéo và cùng một quãng đường. So sánh hai nghiệm thời gian.',
    'Each arrival time depends on mass, pull and the same distance. Compare the two solved times.',
  ),
};

export const CARGO_TOW_POE: Poe = {
  id: 'cargoTow.force',
  topic: 'cargoTow',
  param: 'F',
  factor: 2,
  answer: 'time_end',
  question: L(
    'Nếu lực kéo tăng gấp đôi, thời gian đến vạch tăng, giảm hay không đổi?',
    'If the pull doubles, does the arrival time go up, go down or stay the same?',
  ),
  choices: [
    { kind: 'direction', dir: 'up' },
    { kind: 'direction', dir: 'down' },
    { kind: 'direction', dir: 'same' },
  ],
};
