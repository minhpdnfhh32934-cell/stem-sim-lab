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
  goal: { answer: 'first_slide_step', kind: 'target', value: 1, tol: 0 },
  hint: L(
    'Tìm góc tới hạn từ μs, nhớ rằng đúng bằng ngưỡng thì ma sát nghỉ vẫn giữ thùng.',
    'Find the threshold from μs, remembering that static friction still holds at exact equality.',
  ),
};

export const DUMP_BED_POE: Poe = {
  id: 'dumpBed.halfKineticFriction',
  topic: 'dumpBed',
  param: 'muK',
  factor: 0.5,
  answer: 'critical_angle',
  question: L(
    'Nếu giảm một nửa μk, góc tới hạn tăng, giảm hay không đổi?',
    'If μk is halved, does the critical angle go up, down or stay the same?',
  ),
  choices: [
    { kind: 'direction', dir: 'up' },
    { kind: 'direction', dir: 'down' },
    { kind: 'direction', dir: 'same' },
  ],
};
