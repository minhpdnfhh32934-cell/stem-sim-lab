import type { LocalizedText } from '@/core/data/dataset';
import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';

const L = (vi: string, en: string): LocalizedText => ({ vi, en });

export const DUMP_BED_CHALLENGE: Challenge = {
  id: 'dumpBed.firstSlidingStep',
  topic: 'dumpBed',
  title: L(
    'Tìm bậc góc đầu tiên làm thùng trượt',
    'Find the first angle step that makes the crate slide',
  ),
  task: L(
    'Chỉnh góc sàn đến bậc 1° đầu tiên làm thùng trượt; bậc ngay trước đó phải còn đứng yên.',
    'Set the bed angle to the first 1° step that makes the crate slide; the step before it must still be at rest.',
  ),
  controls: ['theta'],
  // Of the 1° steps only the first one that slides is this near the critical angle.
  goal: {
    answer: 'angle_excess',
    kind: 'target',
    value: (0.2 * Math.PI) / 180,
    tol: (0.1 * Math.PI) / 180,
  },
  hint: L(
    'Tìm góc tới hạn từ μₙ, nhớ rằng đúng bằng ngưỡng thì ma sát nghỉ vẫn giữ thùng.',
    'Find the threshold from μₛ, remembering that static friction still holds at exact equality.',
  ),
};

export const DUMP_BED_POE: Poe = {
  id: 'dumpBed.halfKineticFriction',
  topic: 'dumpBed',
  param: 'muK',
  factor: 0.5,
  answer: 'critical_angle',
  question: L(
    'Nếu giảm một nửa μₜ, góc tới hạn tăng, giảm hay không đổi?',
    'If μₖ is halved, does the critical angle go up, down or stay the same?',
  ),
  choices: [
    { kind: 'direction', dir: 'up' },
    { kind: 'direction', dir: 'down' },
    { kind: 'direction', dir: 'same' },
  ],
};
