import type { LocalizedText } from '@/core/data/dataset';
import { toSI } from '@/core/units';
import type { ParamSource, Params, PhysicsScene } from '@/physics/types';
import { DRONE_LANDING_TOLERANCE, DRONE_LANDING_MAT_DISTANCE } from '@/physics/projectile/variants';
import { COASTING_CART_CHALLENGE } from '@/physics/incline/coastingCart/learning';
import { CARGO_TOW_CHALLENGE } from '@/physics/incline/cargoTow/learning';
import { DUMP_BED_CHALLENGE } from '@/physics/incline/dumpBed/learning';
import { CATCH_UP_CHALLENGE } from '@/physics/linear/catchUp/learning';
import { GO_AND_RETURN_CHALLENGE } from '@/physics/linear/goAndReturn/learning';
import { BAG_SLIDE_CHALLENGE } from '@/physics/incline/bagSlide/learning';
import { RAMP_WINCH_CHALLENGE } from '@/physics/incline/rampWinch/learning';
import { AIR_TRACK_CHALLENGE } from '@/physics/collision/airTrack/learning';
import { SPRING_LAUNCHER_CHALLENGE } from '@/physics/thirdlaw/springLauncher/learning';
import { FALL_MARKER_CHALLENGE } from '@/physics/projectile/fallMarker/learning';
import { TWIN_DROP_CHALLENGE } from '@/physics/projectile/twinDrop/learning';
import { BALL_RISE_CHALLENGE } from '@/physics/fluid/ballRise/learning';
import { KITE_BALANCE_CHALLENGE } from '@/physics/forces/kiteBalance/learning';
import { RING_METERS_CHALLENGE } from '@/physics/forces/ringMeters/learning';

/**
 * "Thử thách nhỏ" (PROMPT_PHAN_2 A4.1): the learner changes one or two parameters to reach a
 * goal on an answer of the scene. The goal is checked with the scene's own `solve()` — the same
 * engine-computed answers as "Lời giải" — so no number here is written by hand except the target
 * of a `target` goal, which the tests prove reachable inside the slider range.
 */
export type ChallengeGoal =
  | { answer: string; kind: 'max' | 'min' }
  /** `value` and `tol` in SI. */
  | { answer: string; kind: 'target'; value: number; tol: number };

export interface Challenge {
  id: string;
  topic: string;
  title: LocalizedText;
  task: LocalizedText;
  /** Parameters the learner may change. Every other parameter stays at `start`. */
  controls: string[];
  /** Starting values (SI) on top of the scene defaults. */
  start?: Params;
  goal: ChallengeGoal;
  hint: LocalizedText;
}

const L = (vi: string, en: string): LocalizedText => ({ vi, en });

export const CHALLENGES: readonly Challenge[] = [
  DUMP_BED_CHALLENGE,
  GO_AND_RETURN_CHALLENGE,
  CATCH_UP_CHALLENGE,
  BAG_SLIDE_CHALLENGE,
  {
    id: 'uniformMotion.meet5',
    topic: 'uniformMotion',
    title: L('Hẹn gặp lúc 5 giây', 'Meet at 5 seconds'),
    task: L(
      'Chỉnh vận tốc của xe B để hai xe gặp nhau đúng lúc t\u00a0=\u00a05\u00a0s.',
      'Set car B’s velocity so that the two cars meet at exactly t\u00a0=\u00a05\u00a0s.',
    ),
    controls: ['vB'],
    goal: { answer: 'meet_time', kind: 'target', value: 5, tol: 0.1 },
    hint: L(
      'Hai xe đi ngược chiều. Xe B chạy nhanh hơn thì gặp sớm hơn hay muộn hơn?',
      'The cars move towards each other. Does a faster car B meet earlier or later?',
    ),
  },
  {
    id: 'uniformAcceleration.stop50',
    topic: 'uniformAcceleration',
    title: L('Phanh dừng sau 50 m', 'Stop within 50 m'),
    task: L(
      'Chỉnh gia tốc (hãm) của xe A để xe dừng lại sau đúng 50 m.',
      'Set car A’s (braking) acceleration so that it stops after exactly 50 m.',
    ),
    controls: ['aA'],
    goal: { answer: 'stop_distance_A', kind: 'target', value: 50, tol: 1 },
    hint: L(
      'Gia tốc phải ngược dấu với vận tốc. Hãm mạnh hơn thì quãng đường dừng thay đổi thế nào?',
      'The acceleration must oppose the velocity. How does harder braking change the distance?',
    ),
  },
  {
    id: 'freeFall.t2',
    topic: 'freeFall',
    title: L('Rơi đúng 2 giây', 'Fall for 2 seconds'),
    task: L(
      'Chọn độ cao thả vật để vật chạm đất sau đúng 2 s.',
      'Choose the drop height so that the object lands after exactly 2 s.',
    ),
    controls: ['h0'],
    goal: { answer: 'time_of_flight', kind: 'target', value: 2, tol: 0.05 },
    hint: L(
      'Thử vài độ cao rồi xem "Thời gian chuyển động" ở thẻ Lời giải.',
      'Try a few heights and read "Time of flight" in the Solution tab.',
    ),
  },
  {
    id: 'gravityTiming.bestGate',
    topic: 'gravityTiming',
    title: L('Đồng hồ kém mà vẫn đo tốt', 'A good result from a coarse timer'),
    task: L(
      'Đồng hồ chỉ có độ chia 0,01 s. Đặt cổng quang ở đâu để độ lệch lớn nhất mà độ chia này có thể gây ra là nhỏ nhất?',
      'The timer only has a division of 0.01 s. Where should the light gate be so that the largest deviation this division can cause is as small as possible?',
    ),
    controls: ['s'],
    start: { s: 0.3, tau: 0.01 },
    goal: { answer: 'max_deviation', kind: 'min' },
    hint: L(
      'Số chỉ của đồng hồ lệch nhiều nhất nửa độ chia, dù rơi ngắn hay dài. So với thời gian rơi dài, phần lệch đó lớn hay nhỏ? Cổng ở gần vẫn có lúc cho g đúng, nhưng đó là nhờ may.',
      'The reading is off by half a division at most, for a short fall or a long one. Is that a large or a small part of a long time? A near gate may still give the right g, but only by luck.',
    ),
  },
  FALL_MARKER_CHALLENGE,
  TWIN_DROP_CHALLENGE,
  BALL_RISE_CHALLENGE,
  KITE_BALANCE_CHALLENGE,
  RING_METERS_CHALLENGE,
  {
    id: 'reactionRuler.t015',
    topic: 'reactionRuler',
    title: L('Phản xạ 0,15 giây', 'A reaction time of 0.15 s'),
    task: L(
      'Phải bắt thước ở vạch nào để thời gian phản xạ đúng 0,15 s?',
      'At which mark must the ruler be caught for a reaction time of exactly 0.15 s?',
    ),
    controls: ['d'],
    goal: { answer: 'reaction_time', kind: 'target', value: 0.15, tol: 0.002 },
    hint: L(
      'Dãy số bên trái thước ghi thời gian rơi tới từng vạch có ghi số. Vạch cần tìm nằm giữa hai vạch như thế.',
      'The numbers on the left of the ruler give the time to fall to each numbered mark. The mark you want lies between two of them.',
    ),
  },
  {
    id: 'horizontalProjectile.range40',
    topic: 'horizontalProjectile',
    title: L('Ném trúng đích 40 m', 'Hit a target 40 m away'),
    task: L(
      'Chỉnh vận tốc ném để vật rơi cách chân tháp đúng 40 m.',
      'Set the launch speed so that the object lands exactly 40 m from the foot of the tower.',
    ),
    controls: ['v0'],
    goal: { answer: 'range', kind: 'target', value: 40, tol: 0.5 },
    hint: L(
      'Độ cao không đổi nên thời gian rơi không đổi. Tầm xa phụ thuộc vận tốc ném thế nào?',
      'The height is fixed, so the fall time is fixed. How does the range depend on the speed?',
    ),
  },
  {
    id: 'droneDrop.landingMat',
    topic: 'droneDrop',
    title: L('Thả hàng vào tấm đích', 'Drop onto the landing mat'),
    task: L(
      'Chỉnh độ cao thả để kiện hàng rơi lên tấm đích trong mô hình.',
      'Adjust the release height so the parcel lands on the target mat in the model.',
    ),
    controls: ['h0'],
    start: { h0: 10 },
    goal: {
      answer: 'range',
      kind: 'target',
      value: DRONE_LANDING_MAT_DISTANCE,
      tol: DRONE_LANDING_TOLERANCE,
    },
    hint: L(
      'Thả cao hơn thì kiện hàng bay lâu hơn và rơi xa hơn; thả thấp hơn thì rơi gần hơn.',
      'From higher up the parcel stays in the air longer and lands farther away; from lower down it lands nearer.',
    ),
  },
  {
    id: 'tableEdge.mat1',
    topic: 'tableEdge',
    title: L('Bi rơi cách chân bàn khoảng 1 m', 'Land about 1 m from the table foot'),
    task: L(
      'Chỉnh tốc độ lúc viên bi rời mép bàn để nó rơi cách chân bàn khoảng 1 m (sai lệch tối đa 5 cm).',
      'Set the marble’s speed as it leaves the table so it lands about 1 m from the table foot (within 5 cm).',
    ),
    controls: ['v0'],
    goal: { answer: 'range', kind: 'target', value: 1, tol: 0.05 },
    hint: L(
      'Độ cao bàn quyết định thời gian rơi; trong thời gian đó, vận tốc ngang quyết định tầm xa.',
      'The table height determines the fall time; during that time, horizontal speed sets the range.',
    ),
  },
  {
    id: 'obliqueProjectile.maxRange',
    topic: 'obliqueProjectile',
    title: L('Bay xa nhất', 'Longest throw'),
    task: L(
      'Chỉnh góc ném để vật bay xa nhất (giữ nguyên vận tốc ném).',
      'Adjust the launch angle to throw as far as possible (keep the launch speed).',
    ),
    controls: ['angle'],
    start: { angle: (20 * Math.PI) / 180 },
    goal: { answer: 'range', kind: 'max' },
    hint: L(
      'Góc quá nhỏ thì vật bay ngắn, góc quá lớn thì vật bay cao mà không xa. Thử ở giữa.',
      'Too low and it lands early, too high and it goes up instead of far. Try in between.',
    ),
  },
  {
    id: 'shotPut.maxRange',
    topic: 'shotPut',
    title: L('Tìm góc ném xa nhất', 'Find the farthest release angle'),
    task: L(
      'Giữ nguyên độ cao buông và vận tốc ban đầu, tìm góc buông tạ cho tầm xa lớn nhất.',
      'Keep the release height and initial speed fixed, then find the release angle that gives the greatest range.',
    ),
    controls: ['angle'],
    start: { angle: (20 * Math.PI) / 180 },
    goal: { answer: 'range', kind: 'max' },
    hint: L(
      'So sánh các góc quanh 45°. Độ cao buông tạ làm thời gian bay khác với khi ném từ mặt đất.',
      'Compare angles near 45°. A raised release point gives a different flight time from a ground-level throw.',
    ),
  },
  {
    id: 'basketShot.score',
    topic: 'basketShot',
    title: L('Ném vào rổ khi không có sức cản', 'Score without air drag'),
    task: L(
      'Ở góc ném 52° và độ cao buông 2,1 m, chỉnh vận tốc để tâm bóng đi xuống qua vành và vào rổ.',
      'At a 52° launch angle and 2.1 m release height, set the speed so the ball centre descends through the rim and scores.',
    ),
    controls: ['v0'],
    start: { v0: 5.5 },
    goal: { answer: 'basket_miss', kind: 'target', value: 0, tol: 0 },
    hint: L(
      'Bóng phải đi xuống ở cao độ vành; khoảng lệch ngang không được vượt quá nửa đường kính trong của vành trừ bán kính bóng.',
      'The ball must cross rim height while descending; its horizontal offset must fit inside the inner rim radius minus the ball radius.',
    ),
  },
  {
    id: 'basketShotDrag.score',
    topic: 'basketShotDrag',
    title: L('Ném vào rổ khi có sức cản', 'Score with air drag'),
    task: L(
      'Ở góc ném 52° và độ cao buông 2,1 m, chỉnh vận tốc để tâm bóng đi xuống qua vành và vào rổ.',
      'At a 52° launch angle and 2.1 m release height, set the speed so the ball centre descends through the rim and scores.',
    ),
    controls: ['v0'],
    start: { v0: 5.5 },
    goal: { answer: 'basket_miss', kind: 'target', value: 0, tol: 0 },
    hint: L(
      'Sức cản làm giảm vận tốc theo phương ngang trong suốt chuyến bay. Hãy dùng từng bước vận tốc nhỏ để tìm khoảng ném trúng.',
      'Drag reduces horizontal speed throughout the flight. Use small speed steps to find the scoring interval.',
    ),
  },
  {
    id: 'newtonLaws.a3',
    topic: 'newtonLaws',
    title: L('Gia tốc 3 m/s²', 'Acceleration of 3 m/s²'),
    task: L(
      'Chỉnh lực kéo F để vật có gia tốc đúng 3 m/s².',
      'Set the pulling force F so that the block accelerates at exactly 3 m/s².',
    ),
    controls: ['F'],
    goal: { answer: 'acceleration', kind: 'target', value: 3, tol: 0.05 },
    hint: L(
      'Ma sát luôn cản lại. Lực kéo phải lớn hơn ma sát bao nhiêu?',
      'Friction always opposes. How much larger than friction must the pull be?',
    ),
  },
  COASTING_CART_CHALLENGE,
  CARGO_TOW_CHALLENGE,
  {
    id: 'inclinedPlane.t2',
    topic: 'inclinedPlane',
    title: L('Trượt xuống trong 2 giây', 'Slide down in 2 seconds'),
    task: L(
      'Chỉnh góc nghiêng để vật trượt từ đỉnh xuống chân dốc trong đúng 2 s.',
      'Set the incline angle so that the block slides from the top to the bottom in exactly 2 s.',
    ),
    controls: ['theta'],
    goal: { answer: 'time_end', kind: 'target', value: 2, tol: 0.05 },
    hint: L(
      'Dốc thoải quá thì vật không trượt (ma sát nghỉ giữ lại). Dốc hơn thì trượt nhanh hơn.',
      'Too gentle and static friction holds the block. Steeper slopes make it faster.',
    ),
  },
  {
    id: 'pulley.a3',
    topic: 'pulley',
    title: L('Hệ tăng tốc 3 m/s²', 'System accelerates at 3 m/s²'),
    task: L(
      'Chỉnh khối lượng m₂ để hệ có gia tốc đúng 3 m/s².',
      'Set the mass m₂ so that the system accelerates at exactly 3 m/s².',
    ),
    controls: ['m2'],
    goal: { answer: 'acceleration', kind: 'target', value: 3, tol: 0.05 },
    hint: L(
      'Vật treo nặng hơn thì kéo mạnh hơn, nhưng cả hệ cũng nặng hơn.',
      'A heavier hanging mass pulls harder, but the whole system is heavier too.',
    ),
  },
  {
    id: 'hookeSpring.stretch5',
    topic: 'hookeSpring',
    title: L('Lò xo dãn 5 cm', 'Stretch the spring by 5 cm'),
    task: L(
      'Chọn khối lượng của vật để khi vật đứng yên ở vị trí cân bằng (VTCB), lò xo dãn 5 cm (lệch không quá 0,1 cm).',
      'Choose the mass so that the stretch of the spring at rest (the static extension) is 5 cm (within 0.1 cm).',
    ),
    controls: ['m'],
    // At the default 50 N/m, 5 cm would lie between two steps of the mass slider.
    start: { k: 100 },
    goal: { answer: 'static_extension', kind: 'target', value: 0.05, tol: 0.001 },
    hint: L(
      'Khi vật đứng yên, lực đàn hồi của lò xo bằng trọng lượng của vật. Vật nặng hơn thì lò xo dãn nhiều hơn hay ít hơn?',
      'At rest, the spring force equals the weight of the mass. Does a heavier mass stretch the spring more or less?',
    ),
  },
  {
    id: 'springPendulum.T05',
    topic: 'springPendulum',
    title: L('Chu kì 0,5 giây', 'Period of 0.5 s'),
    task: L(
      'Chỉnh khối lượng của vật để chu kì dao động đúng 0,5 s.',
      'Set the mass so that the period is exactly 0.5 s.',
    ),
    controls: ['m'],
    goal: { answer: 'period', kind: 'target', value: 0.5, tol: 0.01 },
    hint: L(
      'Vật nặng hơn thì dao động nhanh hơn hay chậm hơn?',
      'Does a heavier mass oscillate faster or slower?',
    ),
  },
  {
    id: 'simplePendulum.T15',
    topic: 'simplePendulum',
    title: L('Chu kì 1,5 giây', 'Period of 1.5 s'),
    task: L(
      'Chỉnh chiều dài dây để chu kì (góc nhỏ) T₀ đúng 1,5 s.',
      'Set the string length so that the small-angle period T₀ is exactly 1.5 s.',
    ),
    controls: ['L'],
    goal: { answer: 'period_small', kind: 'target', value: 1.5, tol: 0.01 },
    hint: L(
      'Dây dài hơn thì con lắc đưa qua đưa lại nhanh hơn hay chậm hơn?',
      'Does a longer string swing faster or slower?',
    ),
  },
  {
    id: 'energyConservation.v10',
    topic: 'energyConservation',
    title: L('Tốc độ 10 m/s ở đáy', '10 m/s at the bottom'),
    task: L(
      'Chỉnh độ cao H để tốc độ tại điểm thấp nhất đúng 10 m/s.',
      'Set the height H so that the speed at the lowest point is exactly 10 m/s.',
    ),
    controls: ['H'],
    goal: { answer: 'v_low', kind: 'target', value: 10, tol: 0.1 },
    hint: L(
      'Thế năng ở trên cao biến thành động năng ở dưới thấp.',
      'Potential energy at the top turns into kinetic energy at the bottom.',
    ),
  },
  AIR_TRACK_CHALLENGE,
  {
    id: 'collisions.stop1',
    topic: 'collisions',
    title: L('Vật 1 đứng yên', 'Stop ball 1'),
    task: L(
      'Chỉnh khối lượng m₂ để sau va chạm vật 1 đứng yên.',
      'Set the mass m₂ so that ball 1 stops after the collision.',
    ),
    controls: ['m2'],
    goal: { answer: 'v1x_after', kind: 'target', value: 0, tol: 0.03 },
    hint: L(
      'Thử m₂ lớn hơn và nhỏ hơn m₁: vật 1 bật lại hay đi tiếp?',
      'Try m₂ larger and smaller than m₁: does ball 1 bounce back or keep going?',
    ),
  },
  {
    id: 'newtonThirdLaw.ratio3',
    topic: 'newtonThirdLaw',
    title: L('Xe 1 nhanh gấp 3 lần', 'Cart 1 three times as fast'),
    task: L(
      'Chỉnh khối lượng xe 2 để sau khi lò xo bung, xe 1 chạy nhanh gấp 3 lần xe 2.',
      'Set the mass of cart 2 so that, after the spring pushes them apart, cart 1 moves three times as fast as cart 2.',
    ),
    controls: ['m2'],
    goal: { answer: 'speedRatio', kind: 'target', value: 3, tol: 0.03 },
    hint: L(
      'Hai xe nhận hai lực bằng nhau trong cùng một khoảng thời gian: xe nào nặng hơn thì chạy chậm hơn bao nhiêu lần?',
      'Both carts get equal forces for the same time: how many times slower is the heavier one?',
    ),
  },
  SPRING_LAUNCHER_CHALLENGE,
  {
    id: 'fluidFall.vt10',
    topic: 'fluidFall',
    title: L('Tốc độ giới hạn 10 m/s', 'A terminal speed of 10 m/s'),
    task: L(
      'Giữ nguyên kích thước quả cầu, chỉnh khối lượng để tốc độ giới hạn trong không khí đúng 10 m/s.',
      'Keeping the size of the sphere, set its mass so that its terminal speed in air is exactly 10 m/s.',
    ),
    controls: ['m'],
    start: { fluid: 0 },
    goal: { answer: 'vt', kind: 'target', value: 10, tol: 0.1 },
    hint: L(
      'Ở tốc độ giới hạn, lực cản bằng trọng lực trừ lực đẩy. Lực cản tăng theo bình phương tốc độ.',
      'At the terminal speed the drag equals weight minus upthrust, and drag grows with the square of the speed.',
    ),
  },
  {
    id: 'forceComposition.balance',
    topic: 'forceComposition',
    title: L('Giữ vòng đứng yên', 'Keep the ring at rest'),
    task: L(
      'Hướng của lực thứ ba đã được chọn sẵn. Chỉnh độ lớn của nó để ba lực cân bằng và vòng đứng yên.',
      'The third force already points the right way. Set its size so that the three forces balance and the ring stays at rest.',
    ),
    controls: ['F3'],
    // Exactly opposite 3 N along x and 4 N along y; rounded to −127° the ring would still move.
    start: { count: 3, a3: Math.atan2(-4, -3) },
    goal: { answer: 'R', kind: 'target', value: 0, tol: 0.001 },
    hint: L(
      'Hợp lực của hai lực 3 N và 4 N vuông góc có độ lớn bao nhiêu? Lực thứ ba phải bằng đúng hợp lực đó.',
      'How large is the resultant of 3 N and 4 N at right angles? The third force must be exactly that large.',
    ),
  },
  {
    id: 'stringTension.equal',
    topic: 'stringTension',
    title: L('Hai dây căng như nhau', 'Equal tensions'),
    task: L(
      'Dây trái nghiêng 30° so với phương thẳng đứng. Chỉnh góc của dây phải để hai dây có lực căng bằng nhau.',
      'The left string is 30° from the vertical. Set the angle of the right string so that both strings pull equally hard.',
    ),
    controls: ['a2'],
    start: { strings: 2, a1: Math.PI / 6 },
    goal: { answer: 'ratio', kind: 'target', value: 1, tol: 0.02 },
    hint: L(
      'Theo phương ngang, hai thành phần T₁ sin α₁ và T₂ sin α₂ phải bằng nhau.',
      'Horizontally, T₁ sin α₁ and T₂ sin α₂ must be equal.',
    ),
  },
  {
    id: 'torqueBalance.level',
    topic: 'torqueBalance',
    title: L('Thanh nằm ngang', 'A level beam'),
    task: L(
      'Vật bên trái nặng 1,5 kg cách trục 0,4 m. Dời vật bên phải (1 kg) để thanh đứng yên nằm ngang.',
      'The left weight of 1.5 kg sits 0.4 m from the axle. Move the right weight (1 kg) so that the beam stays level.',
    ),
    controls: ['d2'],
    goal: { answer: 'Mnet', kind: 'target', value: 0, tol: 0.05 },
    hint: L(
      'Thanh cân bằng khi m₁d₁ = m₂d₂: vật nhẹ hơn phải ở xa trục hơn bao nhiêu lần?',
      'The beam balances when m₁d₁ = m₂d₂: how many times farther from the axle must the lighter weight be?',
    ),
  },
  RAMP_WINCH_CHALLENGE,
  {
    id: 'workPower.h80',
    topic: 'workPower',
    title: L('Hiệu suất 80 %', 'An efficiency of 80 %'),
    task: L(
      'Kéo thùng 10 kg lên dốc 30° bằng lực 80 N song song với mặt dốc. Chỉnh hệ số ma sát để hiệu suất đúng 80 %.',
      'A 10 kg crate is pulled up a 30° slope by an 80 N force along it. Set the friction coefficient so that the efficiency is exactly 80 %.',
    ),
    controls: ['mu'],
    goal: { answer: 'H', kind: 'target', value: 0.8, tol: 0.01 },
    hint: L(
      'Phần công bị mất là công của lực ma sát. Ma sát lớn hơn thì hiệu suất tăng hay giảm?',
      'The lost work is the work of friction. Does more friction raise or lower the efficiency?',
    ),
  },
  {
    id: 'liquidPressure.atm2',
    topic: 'liquidPressure',
    title: L('Áp suất 2 atm', 'A pressure of 2 atm'),
    task: L(
      'Trong nước, dưới không khí ở áp suất 1 atm. Chỉnh độ sâu của điểm để áp suất toàn phần tại đó đúng 2 atm (202,65 kPa).',
      'In water, under air at 1 atm. Set the depth of the point so that the total pressure there is exactly 2 atm (202.65 kPa).',
    ),
    controls: ['h'],
    // One 0,1 m step of h moves p by ρg·0,1 ≈ 980 Pa: the nearest step is within about 500 Pa.
    goal: { answer: 'p', kind: 'target', value: 202650, tol: 1000 },
    hint: L(
      'Phần áp suất do nước gây ra phải bằng đúng 1 atm. Xuống sâu bao nhiêu thì ρgh = 101,325 kPa?',
      'The part caused by the water must be exactly 1 atm. How deep is ρgh = 101.325 kPa?',
    ),
  },
  {
    id: 'uniformCircularMotion.a16',
    topic: 'uniformCircularMotion',
    title: L('Gia tốc hướng tâm 16 m/s²', 'Centripetal acceleration of 16 m/s²'),
    task: L(
      'Giữ bán kính 1 m, chỉnh tốc độ v để gia tốc hướng tâm đúng 16 m/s².',
      'Keeping the 1 m radius, set the speed v so that the centripetal acceleration is exactly 16 m/s².',
    ),
    controls: ['v'],
    // mode 0 = "Biết tốc độ v".
    start: { mode: 0 },
    goal: { answer: 'a_c', kind: 'target', value: 16, tol: 0.2 },
    hint: L(
      'Tốc độ tăng gấp đôi thì gia tốc hướng tâm tăng mấy lần?',
      'If the speed doubles, how many times larger is the centripetal acceleration?',
    ),
  },
  {
    id: 'travellingWave.lambda1',
    topic: 'travellingWave',
    title: L('Bước sóng 1 m', 'A wavelength of 1 m'),
    task: L(
      'Sóng truyền với tốc độ 2 m/s. Chỉnh tần số của nguồn để bước sóng đúng 1 m.',
      'The wave travels at 2 m/s. Set the frequency of the source so that the wavelength is exactly 1 m.',
    ),
    controls: ['f'],
    goal: { answer: 'lambda', kind: 'target', value: 1, tol: 0.01 },
    hint: L(
      'Bước sóng là quãng đường sóng đi được trong một chu kì: λ = v/f. Cần f bằng bao nhiêu?',
      'The wavelength is how far the wave goes in one period: λ = v/f. What f do you need?',
    ),
  },
  {
    id: 'travellingWave.reach2s',
    topic: 'travellingWave',
    title: L('Sóng tới M sau 2 s', 'The wave reaches M after 2 s'),
    task: L(
      'Giữ tốc độ truyền sóng 2 m/s. Đặt phần tử M (chỉnh khoảng cách hoặc kéo M trên hình) sao cho sóng truyền từ O tới M mất đúng 2 s.',
      'Keeping the wave speed at 2 m/s, place part M (set the distance or drag M on the picture) so that the wave takes exactly 2 s to go from O to M.',
    ),
    controls: ['xM'],
    goal: { answer: 'tM', kind: 'target', value: 2, tol: 0.01 },
    hint: L(
      'Sóng đi đều với tốc độ v: trong 2 s nó đi được bao xa?',
      'The wave moves steadily at speed v: how far does it go in 2 s?',
    ),
  },
  {
    id: 'electricPotential.v9',
    topic: 'electricPotential',
    title: L('Điện thế 9 V', 'A potential of 9 V'),
    task: L(
      'Giữ hai bản cách nhau 4 cm, hiệu điện thế 36 V. Đặt điểm M (chỉnh khoảng cách tới bản âm hoặc kéo M trên hình) sao cho điện thế tại M đúng 9 V.',
      'Keeping the plates 4 cm apart at 36 V, place point M (set its distance to the negative plate or drag it on the picture) so that the potential at M is exactly 9 V.',
    ),
    controls: ['hM'],
    goal: { answer: 'VM', kind: 'target', value: 9, tol: 0.05 },
    hint: L(
      'Điện thế tăng đều từ 0 ở bản âm tới 36 V ở bản dương: V = Eh với E = U/d.',
      'The potential rises steadily from 0 at the negative plate to 36 V at the positive one: V = Eh with E = U/d.',
    ),
  },
  {
    id: 'capacitor.c2uF',
    topic: 'capacitor',
    title: L('Bộ tụ 2 µF', 'A 2 µF bank'),
    task: L(
      'Hai tụ ghép nối tiếp, tụ 1 có điện dung 3 µF. Chỉnh điện dung tụ 2 để bộ tụ có điện dung đúng 2 µF.',
      'Two capacitors in series, capacitor 1 of 3 µF. Set capacitor 2 so that the bank is exactly 2 µF.',
    ),
    controls: ['C2'],
    start: { mode: 1, count: 2, C1: 3e-6 },
    goal: { answer: 'C', kind: 'target', value: 2e-6, tol: 0.02e-6 },
    hint: L(
      'Nối tiếp: 1/C = 1/C₁ + 1/C₂. Bộ tụ luôn nhỏ hơn tụ nhỏ nhất.',
      'In series: 1/C = 1/C₁ + 1/C₂. The bank is always smaller than the smallest capacitor.',
    ),
  },
  {
    id: 'electricCurrent.v02',
    topic: 'electricCurrent',
    title: L('Tốc độ dịch chuyển có hướng 0,2 mm/s', 'A drift speed of 0.2 mm/s'),
    task: L(
      'Giữ dây đồng đường kính 2 mm. Chỉnh cường độ dòng điện để tốc độ dịch chuyển có hướng (tốc độ trôi) của các electron tự do là 0,2 mm/s.',
      'Keeping the 2 mm copper wire, set the current so that the free electrons drift at 0.2 mm/s.',
    ),
    controls: ['I'],
    goal: { answer: 'v', kind: 'target', value: 2e-4, tol: 2e-6 },
    hint: L(
      'Từ I = Snve: tốc độ dịch chuyển có hướng tỉ lệ thuận với I. Với 5 A thì v ≈ 0,12 mm/s.',
      'From I = Snve the drift speed is proportional to I. At 5 A, v ≈ 0.12 mm/s.',
    ),
  },
  {
    id: 'standingWave.f50',
    topic: 'standingWave',
    title: L('Tần số 50 Hz', 'A frequency of 50 Hz'),
    task: L(
      'Giữ dây dài 1,2 m với 3 bó sóng, chỉnh lực căng dây để tần số sóng dừng đúng 50 Hz.',
      'Keeping the 1.2 m string with 3 loops, set the tension so that the standing wave is at exactly 50 Hz.',
    ),
    controls: ['tension'],
    // mode 0 = "Tìm f (biết L, v, n)"; vFrom 1 = v from the tension and the linear density.
    start: { mode: 0, vFrom: 1 },
    goal: { answer: 'frequency', kind: 'target', value: 50, tol: 0.5 },
    hint: L(
      'Tần số tỉ lệ với tốc độ truyền sóng v\u00a0=\u00a0√(F/μ). Muốn v gấp đôi thì lực căng F phải gấp mấy lần?',
      'The frequency is proportional to the wave speed v\u00a0=\u00a0√(F/μ). To double v, how many times larger must the tension F be?',
    ),
  },
  {
    id: 'interference.max9',
    topic: 'interference',
    title: L('Đúng 9 vân cực đại', 'Exactly 9 maxima'),
    task: L(
      'Giữ tần số và tốc độ truyền sóng (bước sóng 3\u00a0cm), chỉnh khoảng cách hai nguồn để giữa S₁ và S₂ có đúng 9 cực đại (không kể hai nguồn). Bạn có thể kéo một nguồn trên hình; kéo điểm M không làm đổi số cực đại.',
      'Keeping the frequency and the wave speed (wavelength 3\u00a0cm), set the source separation so that there are exactly 9 maxima between S₁ and S₂ (sources excluded). You can drag a source on the picture; dragging point M does not change the number of maxima.',
    ),
    // M (d₁, d₂) may be dragged too: the number of maxima does not depend on it.
    controls: ['d', 'd1', 'd2'],
    goal: { answer: 'maxima', kind: 'target', value: 9, tol: 0.5 },
    hint: L(
      'Hai cực đại liên tiếp trên S₁S₂ cách nhau nửa bước sóng. Thêm hai cực đại (một mỗi bên) thì S₁S₂ phải dài thêm khoảng bao nhiêu?',
      'Neighbouring maxima on S₁S₂ are half a wavelength apart. To add two maxima (one on each side), about how much longer must S₁S₂ be?',
    ),
  },
  {
    id: 'electricField.plates8000',
    topic: 'electricField',
    title: L('Điện trường đều 8.000 V/m', 'A uniform field of 8,000 V/m'),
    task: L(
      'Tụ điện phẳng (SimLab chuyển sang khi bạn bắt đầu thử thách): giữ khoảng cách hai bản 2\u00a0cm, chỉnh hiệu điện thế U để điện trường giữa hai bản đúng 8.000\u00a0V/m.',
      'Parallel-plate capacitor (SimLab switches to it when you start the challenge): keeping the plates 2\u00a0cm apart, set the voltage U so that the field between them is exactly 8,000\u00a0V/m.',
    ),
    controls: ['U'],
    // mode 1 = "Tụ điện phẳng".
    start: { mode: 1 },
    goal: { answer: 'E', kind: 'target', value: 8000, tol: 25 },
    hint: L(
      'Hiệu điện thế tăng gấp đôi thì điện trường giữa hai bản thay đổi thế nào?',
      'If the voltage doubles, how does the field between the plates change?',
    ),
  },
  {
    id: 'forcedOscillation.resonance',
    topic: 'forcedOscillation',
    title: L('Tìm cộng hưởng', 'Find the resonance'),
    task: L(
      'Vật 0,5\u00a0kg gắn lò xo 50\u00a0N/m, lực cản 0,5\u00a0kg/s, ngoại lực biên độ 1\u00a0N (SimLab đặt sẵn khi bạn bắt đầu). Chỉnh tần số góc Ω của ngoại lực để biên độ dao động ổn định lớn nhất.',
      'A 0.5\u00a0kg body on a 50\u00a0N/m spring, damping 0.5\u00a0kg/s, driving force amplitude 1\u00a0N (SimLab sets this when you start). Tune the driving angular frequency Ω so that the steady amplitude is largest.',
    ),
    controls: ['Omega'],
    start: { Omega: 4, F0: 1, b: 0.5, m: 0.5, k: 50, x0: 0 },
    goal: { answer: 'A', kind: 'max' },
    hint: L(
      'So Ω với tần số góc riêng của con lắc ω₀ = √(k/m).',
      'Compare Ω with the natural angular frequency ω₀ = √(k/m).',
    ),
  },
  {
    id: 'dcCircuit.maxPower',
    topic: 'dcCircuit',
    title: L('Công suất mạch ngoài lớn nhất', 'Most power to the external circuit'),
    task: L(
      'Nguồn E\u00a0=\u00a012\u00a0V có điện trở trong r\u00a0=\u00a02\u00a0Ω, mạch ngoài chỉ có R₁ (SimLab đặt sẵn khi bạn bắt đầu). Chỉnh R₁ để công suất mạch ngoài lớn nhất.',
      'A 12\u00a0V source with internal resistance r\u00a0=\u00a02\u00a0Ω feeds R₁ alone (SimLab sets this when you start). Adjust R₁ so that the external circuit gets the most power.',
    ),
    controls: ['R1'],
    start: { layout: 0, emf: 12, rInt: 2, R1: 10 },
    goal: { answer: 'P_out', kind: 'max' },
    hint: L(
      'R₁ quá nhỏ thì U nhỏ, R₁ quá lớn thì I nhỏ. Thử so R₁ với điện trở trong r.',
      'Too small an R₁ gives a small U, too large a small I. Compare R₁ with the internal resistance r.',
    ),
  },
  {
    id: 'keplerOrbit.ratio3',
    topic: 'keplerOrbit',
    title: L('Nhanh gấp 3 lần ở cận nhật', 'Three times faster at perihelion'),
    task: L(
      'Chỉnh tâm sai e của quỹ đạo để tốc độ của hành tinh ở cận nhật gấp 3 lần tốc độ ở viễn nhật.',
      'Adjust the eccentricity e so that the planet moves three times faster at perihelion than at aphelion.',
    ),
    controls: ['e'],
    start: { e: 0.2, N: 6, T: 12 },
    goal: { answer: 'speedRatio', kind: 'target', value: 3, tol: 0.05 },
    hint: L(
      'Ở hai đầu trục lớn, r·v như nhau: tỉ số tốc độ bằng tỉ số khoảng cách viễn nhật và cận nhật.',
      'At both ends of the major axis r·v is the same: the speed ratio equals the aphelion-to-perihelion distance ratio.',
    ),
  },
];

export function challengesFor(topic: string): Challenge[] {
  return CHALLENGES.filter((c) => c.topic === topic);
}

/**
 * Parameters at the start of a challenge: scene defaults (with the learner's g from Settings,
 * when given) + `start`.
 */
export function startParams(scene: PhysicsScene, c: Challenge, g?: number): Params {
  const base = { ...scene.defaults, ...c.start };
  return scene.usesGravity && g !== undefined ? { ...base, g } : base;
}

/** Engine answer `id` for `params`, or null when it is not defined (invalid / not finite). */
export function answerValue(scene: PhysicsScene, params: Params, id: string): number | null {
  if ((scene.validate?.(params) ?? []).length > 0) return null;
  try {
    const a = scene.solve(params, 'vi').answers.find((x) => x.id === id);
    return a && Number.isFinite(a.value) ? a.value : null;
  } catch {
    return null;
  }
}

/** Slider range of a control in SI. */
function rangeSI(scene: PhysicsScene, key: string): [number, number] {
  const def = scene.params.find((d) => d.key === key);
  const unit = def?.unit ?? '1';
  return [toSI(def?.min ?? 0, unit), toSI(def?.max ?? 1, unit)];
}

/**
 * Best value of a `max`/`min` goal over the controls' slider ranges: a grid search refined
 * around the best point (deterministic, uses only `solve()`).
 */
export function optimum(
  scene: PhysicsScene,
  c: Challenge,
  base: Params = startParams(scene, c),
): { value: number; params: Params } {
  const sign = c.goal.kind === 'min' ? -1 : 1;
  const found: { best: { value: number; params: Params } | null } = { best: null };
  const consider = (p: Params) => {
    const v = answerValue(scene, p, c.goal.answer);
    if (v !== null && (found.best === null || sign * v > sign * found.best.value))
      found.best = { value: v, params: p };
  };
  // One or two controls: a grid over the slider ranges, then 3 refinements of ±2 cells.
  let ranges = c.controls.map((k) => rangeSI(scene, k));
  const n = c.controls.length === 1 ? 200 : 40;
  for (let pass = 0; pass < 4; pass++) {
    const axes = ranges.map(([a, b]) =>
      Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n),
    );
    const visit = (i: number, p: Params) => {
      if (i === c.controls.length) {
        consider(p);
        return;
      }
      for (const x of axes[i] ?? []) visit(i + 1, { ...p, [c.controls[i] ?? '']: x });
    };
    visit(0, base);
    const best = found.best;
    if (best === null) break;
    ranges = c.controls.map((k, i) => {
      const [lo, hi] = rangeSI(scene, k);
      const [a0, b0] = ranges[i] ?? [lo, hi];
      const cell = (b0 - a0) / n;
      const x = best.params[k] ?? lo;
      return [Math.max(lo, x - 2 * cell), Math.min(hi, x + 2 * cell)] as [number, number];
    });
  }
  if (found.best === null) throw new Error(`challenge ${c.id}: no valid parameters`);
  return found.best;
}

export type ChallengeStatus =
  | { state: 'invalid' }
  /** A parameter that is not a control was changed: the challenge needs a restart. */
  | { state: 'changed'; keys: string[] }
  | { state: 'trying' | 'done'; value: number; goal: number; tol: number };

/** Relative tolerance of `max`/`min` goals (the slider step is finer than this). */
export const OPTIMUM_TOL = 0.005;

/**
 * Where the learner stands. A challenge starts with every parameter at its default source, so
 * a non-control parameter with source "user"/"problem" means the rules were changed.
 */
export function evaluate(
  scene: PhysicsScene,
  c: Challenge,
  params: Params,
  sources: Record<string, ParamSource>,
  best?: number,
): ChallengeStatus {
  const changed = scene.params
    .map((d) => d.key)
    .filter((k) => !c.controls.includes(k) && (sources[k] ?? 'default') !== 'default');
  if (changed.length > 0) return { state: 'changed', keys: changed };
  const value = answerValue(scene, params, c.goal.answer);
  if (value === null) return { state: 'invalid' };
  if (c.goal.kind === 'target') {
    // A value exactly on the margin counts, whatever its last binary digit.
    const ok = Math.abs(value - c.goal.value) <= c.goal.tol * (1 + 1e-9);
    return { state: ok ? 'done' : 'trying', value, goal: c.goal.value, tol: c.goal.tol };
  }
  const target = best ?? optimum(scene, c, params).value;
  const tol = Math.abs(target) * OPTIMUM_TOL;
  const ok = c.goal.kind === 'max' ? value >= target - tol : value <= target + tol;
  return { state: ok ? 'done' : 'trying', value, goal: target, tol };
}
