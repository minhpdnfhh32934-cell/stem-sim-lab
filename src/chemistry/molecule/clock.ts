import { storyClock } from '@/biology/storyClock';
import type { StoryStep } from '@/biology/view3d/primitives/story';
import type { ModuleClock } from '@/modules/clock';
import { L, step } from '../common';
import { moleculeById, polarity } from '../data/molecules';
import { startTopic, useMoleculeStore, type MoleculeState, type MoleculeTopic } from './store';
import { crowd, moments } from './story';

const SPREAD = [
  step(
    5,
    L('Các cặp electron đẩy nhau', 'The electron pairs repel'),
    L(
      'Các cặp electron quanh nguyên tử trung tâm đẩy nhau ra xa',
      'The electron pairs round the central atom push each other apart',
    ),
  ),
];

/** Null for a chain with several centres: no single set of pairs to spread. */
export function vseprStory(id: string): readonly StoryStep[] | null {
  const m = moleculeById(id);
  return m && crowd(m) ? SPREAD : null;
}

export function polarityStory(id: string): readonly StoryStep[] | null {
  const m = moleculeById(id);
  if (!m) return null;
  const parts = moments(m);
  if (!parts.length)
    return [
      step(
        4,
        L('Cặp electron chung ở giữa', 'The pair stays in the middle'),
        L(
          'Hai nguyên tử hút như nhau: cặp electron chung ở giữa',
          'Both atoms pull equally: the shared pair stays in the middle',
        ),
      ),
    ];
  const { verdict } = polarity(m);
  const [polar, charged] = [parts.some((p) => p.bond !== null), parts.some((p) => p.bond === null)];
  const steps = [
    polar
      ? step(
          3.5,
          L('Cặp electron chung lệch đi', 'The shared pairs lean'),
          L(
            'Ở liên kết có Δχ ≠ 0, cặp electron chung lệch về nguyên tử hút mạnh hơn',
            'In a bond with Δχ ≠ 0 the shared pair leans to the atom that pulls harder',
          ),
        )
      : step(
          3.5,
          L('Δχ = 0: cặp electron ở giữa', 'Δχ = 0: pairs in the middle'),
          L(
            'Mọi liên kết có Δχ = 0: cặp electron chung ở giữa',
            'Every bond has Δχ = 0: the shared pairs stay in the middle',
          ),
        ),
    polar
      ? step(
          3,
          L('Momen của các liên kết', 'The bond dipoles'),
          charged
            ? L(
                'Liên kết có Δχ ≠ 0 có một momen, hướng về nguyên tử có độ âm điện lớn hơn; điện tích hình thức góp thêm một momen',
                'A bond with Δχ ≠ 0 has a dipole, pointing to the more electronegative atom; the formal charges add one more',
              )
            : L(
                'Mỗi liên kết có Δχ ≠ 0 có một momen, hướng về nguyên tử có độ âm điện lớn hơn',
                'Each bond with Δχ ≠ 0 has a dipole, pointing to the more electronegative atom',
              ),
        )
      : step(
          3,
          L('Momen của điện tích hình thức', 'Dipole of the formal charges'),
          L(
            'Các điện tích hình thức tạo một momen, hướng về phía điện tích âm',
            'The formal charges make a dipole, pointing to the negative side',
          ),
        ),
  ];
  return verdict === 'ion' || verdict === 'unknown'
    ? steps
    : [
        ...steps,
        step(
          4.5,
          L('Cộng các momen', 'The dipoles add up'),
          L(
            'Nối đuôi các momen để cộng: mũi tên cam là tổng, về đúng chỗ cũ thì tổng bằng 0',
            'The dipoles head to tail: the orange arrow is their sum; back at the start, the sum is 0',
          ),
        ),
      ];
}

const clockOf = (
  topic: MoleculeTopic,
  story: (id: string) => readonly StoryStep[] | null,
): ModuleClock => {
  const clock = storyClock<MoleculeState>(
    useMoleculeStore,
    (s) => (s.query.trim() ? null : story(s.id)),
    ({ course = null }) => {
      useMoleculeStore.setState({ course });
    },
  );
  return {
    ...clock,
    // Its molecule first: the opening run is that molecule's.
    open: () => {
      startTopic(topic);
      clock.open();
    },
  };
};

export const vseprClock = clockOf('vsepr', vseprStory);
export const polarityClock = clockOf('bondPolarity', polarityStory);
