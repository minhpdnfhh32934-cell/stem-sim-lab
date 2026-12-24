import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';
import { L } from '@/physics/common/scene-helpers';

const DEG = Math.PI / 180;

export const RING_METERS_CHALLENGE: Challenge = {
  id: 'ringMeters.threeEqual',
  topic: 'ringMeters',
  title: L('Ba lực bằng nhau', 'Three equal forces'),
  task: L(
    'Chỉnh góc của lực kế 1 để cả ba lực bằng nhau.',
    'Adjust the angle of meter 1 until all three forces are equal.',
  ),
  controls: ['a1'],
  start: { Fc: 4, a1: 30 * DEG, a2: 60 * DEG },
  goal: { answer: 'F1', kind: 'target', value: 4, tol: 0.05 },
  hint: L(
    'Ba lực bằng nhau mà cân bằng thì từng đôi hợp với nhau góc 120°.',
    'Three equal forces that balance make 120° with each other.',
  ),
};

export const RING_METERS_POE: Poe = {
  id: 'ringMeters.angle',
  topic: 'ringMeters',
  param: 'a2',
  factor: 4 / 3,
  answer: 'r',
  question: L(
    'Kéo lực kế 2 chếch ra thêm, từ 45° thành 60°, vòng vẫn ở O. Số chỉ của một lực kế thay cho cả hai tăng, giảm hay không đổi?',
    'Meter 2 is swung out from 45° to 60° and the ring stays on O. Does the reading of the one meter that replaces both go up, go down or stay the same?',
  ),
  choices: [
    { kind: 'direction', dir: 'up' },
    { kind: 'direction', dir: 'down' },
    { kind: 'direction', dir: 'same' },
  ],
  start: { Fc: 4, a1: 30 * DEG, a2: 45 * DEG, div: 0.1 },
};
