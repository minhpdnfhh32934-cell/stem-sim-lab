import type { LocalizedText } from '@/core/data/dataset';
import type { Challenge } from '@/learn/challenges';
import type { Poe } from '@/learn/poe';

const L = (vi: string, en: string): LocalizedText => ({ vi, en });

export const DUMP_BED_CHALLENGE: Challenge = {
  id: 'dumpBed.justSliding',
  topic: 'dumpBed',
  title: L('Nghiêng sàn vừa đủ để thùng trượt', 'Tip the bed just enough for the crate to slide'),
  task: L(
    'Chỉnh góc sàn lớn hơn góc tới hạn 0,2° (cho phép lệch 0,1°): thùng vừa đủ trượt.',
    'Set the bed angle 0.2° above the critical angle (within 0.1°): just enough for the crate to slide.',
  ),
  controls: ['theta'],
  // The slider's 22° is within it at the default coefficient (the critical angle has no g in it).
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
