import type { LocalizedText } from '@/core/data/dataset';
import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';

const L = (vi: string, en: string): LocalizedText => ({ vi, en });

export const GO_AND_RETURN_CHALLENGE: Challenge = {
  id: 'goAndReturn.average12',
  topic: 'goAndReturn',
  title: L('Đạt tốc độ trung bình 1,2 m/s', 'Reach an average speed of 1.2 m/s'),
  task: L(
    'Robot đi 6 m rồi lùi 6 m, không nghỉ ở đầu xa. Chỉnh tốc độ lùi để tốc độ trung bình đạt 1,2 m/s.',
    'The robot goes 6 m and backs up 6 m with no wait at the far end. Set its return speed for an average speed of 1.2 m/s.',
  ),
  controls: ['v2'],
  start: { L1: 6, v1: 1, t2: 0, L2: 6, v2: 1 },
  goal: { answer: 'average_speed', kind: 'target', value: 1.2, tol: 0.01 },
  hint: L(
    'Tốc độ trung bình bằng tổng quãng đường chia cho tổng thời gian. Lần lượt tính thời gian đi và thời gian lùi.',
    'Average speed is total distance divided by total time. Find the time going out and the time coming back.',
  ),
};

export const GO_AND_RETURN_POE: Poe = {
  id: 'goAndReturn.L2',
  topic: 'goAndReturn',
  param: 'L2',
  factor: 2,
  answer: 'displacement',
  start: { L1: 6, L2: 3 },
  question: L(
    'Robot lùi về xa gấp đôi (3 m thành 6 m): độ dịch chuyển tăng, giảm hay không đổi?',
    'The robot backs up twice as far (3 m to 6 m): does its displacement go up, down or stay the same?',
  ),
  choices: [
    { kind: 'direction', dir: 'up' },
    { kind: 'direction', dir: 'down' },
    { kind: 'direction', dir: 'same' },
  ],
};
