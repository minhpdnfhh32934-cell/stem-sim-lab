/** What the 3D picture of "Cảm ứng điện từ" says about itself: its pace, and what is illustration. */
import type { LocalizedText } from '@/core/data/dataset';
import { L } from './card';
import { PERIOD_ON_SCREEN } from './clock';
import type { InductionState } from './store';

const POLES = L(
  'Cực N tô đỏ, cực S tô xanh như nam châm thí nghiệm, không phải màu của điện tích dương, âm.',
  'The north pole is painted red and the south pole blue, as on lab magnets; these colours do not mean positive or negative charge.',
);
const FLUX = L(
  'Màng vàng trong khung đậm theo |Φ|, mũi tên B dài theo độ lớn của B; kim vôn kế chỉ suất điện động trung bình trong lúc từ thông đang đổi. Khung dây và nam châm vẽ cùng một cỡ với mọi S, N; số vòng dây vẽ không phải là N.',
  'The yellow film in the coil is as strong as |Φ| and the B arrows as long as B; the voltmeter shows the mean e.m.f. while the flux is changing. The coil and the magnet are drawn the same size for every S and N; the number of turns drawn is not N.',
);
const ELECTRO = L(
  'B thay đổi nên vẽ nam châm điện (không vẽ nguồn nuôi).',
  'B changes, so the magnet is an electromagnet (its supply is not drawn).',
);
const BARE = L(
  'Lúc B = 0, lõi nam châm điện không có cực N, cực S nên để mộc, không tô màu.',
  'While B = 0 the core of the electromagnet has no north or south pole, so it is left unpainted.',
);
const SLOWER = L('Hình quay chậm hơn thật.', 'The machine is shown slowed down.');
const FASTER = L('Hình quay nhanh hơn thật.', 'The machine is shown speeded up.');
const TURNING = L(
  'Tay quay, khung dây và kim vôn kế đi theo góc ωt + α₀ và e(t) app tính; đèn sáng theo e², màng vàng đậm theo |Φ|. Khung dây, nam châm và mũi tên B vẽ cùng một cỡ với mọi S, N, B; số vòng dây vẽ không phải là N.',
  'The hand wheel, the coil and the pointer follow the angle ωt + α₀ and the e(t) the app computes; the lamp glows with e², the yellow film is as strong as |Φ|. The coil, the magnet and the B arrows are drawn the same size for every S, N and B; the number of turns drawn is not N.',
);
const THREE = L(
  'Ba khung vẽ to nhỏ khác nhau để lồng vào nhau, thật ra có cùng S; n₁, Φ₁ và màng vàng là của khung e₁.',
  'The three coils are drawn in different sizes so that they nest, but they have the same S; n₁, Φ₁ and the yellow film belong to the coil of e₁.',
);
/** Above this frequency (Hz) the caption says that no hand turns such a machine. */
const BY_HAND = 5;
const DRIVEN = L(
  'Ở tần số này máy thật do động cơ hay tuabin kéo, không quay tay được.',
  'At this frequency a real machine is driven by an engine or a turbine, not by hand.',
);

/** `speed`: the one chosen on the time bar, which also sets how long a period takes on screen. */
export function inductionCaption(s: InductionState, speed: number): LocalizedText[] {
  if (s.tab === 'flux')
    return [FLUX, ...(s.B1 !== s.B2 ? [ELECTRO, ...(s.B1 * s.B2 <= 0 ? [BARE] : [])] : []), POLES];
  // Seconds a period takes on screen, less the real ones.
  const pace = PERIOD_ON_SCREEN / speed - 1 / s.f;
  return [
    ...(pace > 0 ? [SLOWER] : pace < 0 ? [FASTER] : []),
    TURNING,
    ...(s.threePhase ? [THREE] : []),
    ...(s.f > BY_HAND ? [DRIVEN] : []),
    POLES,
  ];
}
