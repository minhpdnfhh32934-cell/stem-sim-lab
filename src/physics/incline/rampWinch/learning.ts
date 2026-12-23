import type { LocalizedText } from '@/core/data/dataset';
import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';

const L = (vi: string, en: string): LocalizedText => ({ vi, en });

export const RAMP_WINCH_CHALLENGE: Challenge = {
  id: 'rampWinch.pull200',
  topic: 'rampWinch',
  title: L('Tời kéo được khoảng 200 N', 'A winch that pulls about 200 N'),
  task: L(
    'Tời kéo được khoảng 200 N. Chỉnh chiều dài dốc để vừa đủ kéo thùng 40 kg.',
    'The winch pulls about 200 N. Set the ramp length so that this is just enough for the 40 kg crate.',
  ),
  controls: ['L'],
  goal: { answer: 'F', kind: 'target', value: 200, tol: 2 },
  hint: L(
    'Dốc dài hơn thì thoải hơn, phần trọng lực dọc dốc nhỏ đi. Lực ma sát có nhỏ đi nhiều như vậy không?',
    'A longer ramp is gentler, so less of the weight acts along it. Does friction drop as much?',
  ),
};

export const RAMP_WINCH_POE: Poe = {
  id: 'rampWinch.L',
  topic: 'rampWinch',
  param: 'L',
  factor: 2,
  answer: 'work_pull',
  question: L(
    'Dốc dài gấp đôi, cùng độ cao: công của lực kéo tăng, giảm hay không đổi?',
    'A ramp twice as long, the same height: does the work of the pull go up, go down or stay the same?',
  ),
  choices: [
    { kind: 'direction', dir: 'up' },
    { kind: 'direction', dir: 'down' },
    { kind: 'direction', dir: 'same' },
  ],
};
