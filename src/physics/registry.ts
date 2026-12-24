import type { LocalizedText } from '@/core/data/dataset';
import type { Params, PhysicsScene } from './types';

/**
 * Topic id → lazily loaded scene definition. Only scenes listed here are "available"
 * in the Library; everything else shows "Sắp có".
 */
const SCENES: Record<string, () => Promise<PhysicsScene>> = {
  uniformMotion: () => import('./linear/scenes').then((m) => m.uniformMotion),
  uniformAcceleration: () => import('./linear/scenes').then((m) => m.uniformAcceleration),
  goAndReturn: () => import('./linear/goAndReturn/scenes').then((m) => m.goAndReturn),
  catchUp: () => import('./linear/catchUp/scenes').then((m) => m.catchUp),
  forceComposition: () => import('./forces/scenes').then((m) => m.forceComposition),
  ringMeters: () => import('./forces/ringMeters/scenes').then((m) => m.ringMeters),
  newtonLaws: () => import('./incline/scenes').then((m) => m.newtonLaws),
  coastingCart: () => import('./incline/coastingCart/scenes').then((m) => m.coastingCart),
  cargoTow: () => import('./incline/cargoTow/scenes').then((m) => m.cargoTow),
  dumpBed: () => import('./incline/dumpBed/scenes').then((m) => m.dumpBed),
  bagSlide: () => import('./incline/bagSlide/scenes').then((m) => m.bagSlide),
  newtonThirdLaw: () => import('./thirdlaw/scenes').then((m) => m.newtonThirdLaw),
  springLauncher: () => import('./thirdlaw/springLauncher/scenes').then((m) => m.springLauncher),
  stringTension: () => import('./tension/scenes').then((m) => m.stringTension),
  inclinedPlane: () => import('./incline/scenes').then((m) => m.inclinedPlane),
  pulley: () => import('./pulley/scenes').then((m) => m.pulley),
  hookeSpring: () => import('./spring/scenes').then((m) => m.hookeSpring),
  torqueBalance: () => import('./torque/scenes').then((m) => m.torqueBalance),
  fluidFall: () => import('./fluid/scenes').then((m) => m.fluidFall),
  ballRise: () => import('./fluid/ballRise/scenes').then((m) => m.ballRise),
  kiteBalance: () => import('./forces/kiteBalance/scenes').then((m) => m.kiteBalance),
  liquidPressure: () => import('./pressure/scenes').then((m) => m.liquidPressure),
  springPendulum: () => import('./spring/scenes').then((m) => m.springPendulum),
  simplePendulum: () => import('./pendulum/scenes').then((m) => m.simplePendulum),
  workPower: () => import('./work/scenes').then((m) => m.workPower),
  rampWinch: () => import('./incline/rampWinch/scenes').then((m) => m.rampWinch),
  energyConservation: () => import('./track/scenes').then((m) => m.energyConservation),
  collisions: () => import('./collision/scenes').then((m) => m.collisions),
  airTrack: () => import('./collision/airTrack/scenes').then((m) => m.airTrack),
  freeFall: () => import('./projectile/scenes').then((m) => m.freeFall),
  fallMarker: () => import('./projectile/fallMarker/scenes').then((m) => m.fallMarker),
  twinDrop: () => import('./projectile/twinDrop/scenes').then((m) => m.twinDrop),
  horizontalProjectile: () => import('./projectile/scenes').then((m) => m.horizontalProjectile),
  droneDrop: () => import('./projectile/scenes').then((m) => m.droneDrop),
  tableEdge: () => import('./projectile/scenes').then((m) => m.tableEdge),
  obliqueProjectile: () => import('./projectile/scenes').then((m) => m.obliqueProjectile),
  shotPut: () => import('./projectile/scenes').then((m) => m.shotPut),
  basketShot: () => import('./projectile/scenes').then((m) => m.basketShot),
  basketShotDrag: () => import('./projectile/scenes').then((m) => m.basketShotDrag),
  uniformCircularMotion: () => import('./circular/scenes').then((m) => m.uniformCircularMotion),
  interference: () => import('./interference/scenes').then((m) => m.interference),
  standingWave: () => import('./wave/scenes').then((m) => m.standingWave),
  travellingWave: () => import('./travel/scenes').then((m) => m.travellingWave),
  electricPotential: () => import('./potential/scenes').then((m) => m.electricPotential),
  capacitor: () => import('./capacitor/scenes').then((m) => m.capacitor),
  electricCurrent: () => import('./current/scenes').then((m) => m.electricCurrent),
  electricField: () => import('./field/scenes').then((m) => m.electricField),
  forcedOscillation: () => import('./resonance/scenes').then((m) => m.forcedOscillation),
  dcCircuit: () => import('./circuit/scenes').then((m) => m.dcCircuit),
  keplerOrbit: () => import('./kepler/scenes').then((m) => m.keplerOrbit),
  gravityTiming: () => import('./timing/scenes').then((m) => m.gravityTiming),
  reactionRuler: () => import('./timing/scenes').then((m) => m.reactionRuler),
};

export function hasScene(topicId: string): boolean {
  return Object.hasOwn(SCENES, topicId);
}

export async function loadScene(topicId: string): Promise<PhysicsScene> {
  const load = SCENES[topicId];
  if (!load) throw new Error(`No scene for topic "${topicId}"`);
  return load();
}

export function sceneIds(): string[] {
  return Object.keys(SCENES);
}

/**
 * The simulations of one lesson, in the order of the row of buttons over the stage (#454); the
 * first is the library topic itself. Each is a scene of its own, so files, undo, history,
 * challenges and predictions work for it unchanged. One that is also a library topic (`fluidFall`)
 * is a link: the same scene, opened with the lesson's own starting values.
 */
export interface LessonSim {
  id: string;
  /** Starting values (SI) when opened from the row; omitted: the scene's defaults. */
  params?: Params;
  /** Its name in this row, when the shared one (`lessonSims.<id>`) says what another lesson uses it for. */
  name?: LocalizedText;
  /** The question it answers, shown beside the row while it is open. */
  question: LocalizedText;
  /** Id of the answer that settles the question; its label says it in words. */
  answer: string;
}

const LESSON_SIMS: Record<string, readonly LessonSim[]> = {
  uniformMotion: [
    {
      id: 'uniformMotion',
      question: {
        vi: 'Hai xe chạy ngược chiều: gặp nhau lúc nào, ở đâu?',
        en: 'Two cars drive towards each other: when and where do they meet?',
      },
      answer: 'meet_time',
    },
    {
      id: 'goAndReturn',
      params: { L1: 6, v1: 1, t2: 2, L2: 4, v2: 0.5 },
      question: {
        vi: 'Robot đi, nghỉ rồi lùi lại: tốc độ trung bình của cả chuyến là bao nhiêu?',
        en: 'A robot goes out, waits, then backs up: what is its average speed for the whole trip?',
      },
      answer: 'average_speed',
    },
  ],
  uniformAcceleration: [
    {
      id: 'uniformAcceleration',
      question: {
        vi: 'Xe hãm phanh đều: sau bao lâu và bao xa thì dừng?',
        en: 'A car brakes steadily: after what time and distance does it stop?',
      },
      answer: 'stop_distance_A',
    },
    {
      id: 'catchUp',
      params: { vB: 1, t0: 1, a: 0.5, vmax: 1.5 },
      question: {
        vi: 'Robot A xuất phát sau: đuổi kịp robot B ở đâu, hay không kịp?',
        en: 'Robot A starts late: where does it catch robot B, if at all?',
      },
      answer: 'catch_position',
    },
  ],
  forceComposition: [
    {
      id: 'forceComposition',
      question: {
        vi: 'Các lực kéo này cộng lại thành lực nào, và vòng có đứng yên không?',
        en: 'What single force do these pulls add up to, and does the ring stay at rest?',
      },
      answer: 'R',
    },
    {
      id: 'ringMeters',
      question: {
        vi: 'Một lực kế có thay được hai lực kế không?',
        en: 'Can one force meter replace two?',
      },
      answer: 'difference',
    },
  ],
  newtonLaws: [
    {
      id: 'newtonLaws',
      question: {
        vi: 'Lực kéo, khối lượng và ma sát quyết định gia tốc thế nào?',
        en: 'How do the pull, the mass and friction set the acceleration?',
      },
      answer: 'acceleration',
    },
    {
      id: 'coastingCart',
      params: { m: 15, v0: 2, length: 6 },
      question: {
        vi: 'Khi không còn lực đẩy, xe có tự dừng không?',
        en: 'When the push stops, does the cart stop by itself?',
      },
      answer: 'speed_end',
    },
    {
      id: 'cargoTow',
      params: { m: 40, F: 60, length: 4 },
      question: {
        vi: 'Phải tăng lực kéo thế nào để xe chở hàng giữ thời gian vận chuyển?',
        en: 'How must the pull change to keep the loaded cart’s travel time?',
      },
      answer: 'pull_same_time',
    },
    {
      id: 'dumpBed',
      params: { theta: (25 * Math.PI) / 180, muS: 0.4, muK: 0.3, m: 40, d: 2.4 },
      question: {
        vi: 'Nâng sàn xe tới góc nào thì thùng hàng trượt?',
        en: 'At which bed angle does the crate slide?',
      },
      answer: 'critical_angle',
    },
    {
      id: 'bagSlide',
      params: { v0: 4, mu: 0.4, m: 1, L: 3 },
      question: {
        vi: 'Phải đẩy nhanh bao nhiêu để túi dừng đúng vạch?',
        en: 'How fast must the push be for the bag to stop on the line?',
      },
      answer: 'stop_distance',
    },
  ],
  newtonThirdLaw: [
    {
      id: 'newtonThirdLaw',
      question: {
        vi: 'Hai lực lò xo cùng độ lớn, ngược chiều. Khối lượng ảnh hưởng thế nào đến tốc độ mỗi xe?',
        en: 'The spring forces are equal and opposite. How does mass affect the speed of each cart?',
      },
      answer: 'speedRatio',
    },
    {
      id: 'springLauncher',
      params: { m1: 1, m2: 2, k: 20, d: 0.1 },
      question: {
        vi: 'Xe nặng hơn có nhận lực lò xo lớn hơn không?',
        en: 'Does the heavier cart get a larger spring force?',
      },
      answer: 'F0',
    },
  ],
  horizontalProjectile: [
    {
      id: 'horizontalProjectile',
      question: {
        vi: 'Ném ngang nhanh hơn thì vật có rơi lâu hơn không?',
        en: 'Does a faster horizontal throw stay in the air longer?',
      },
      answer: 'time_of_flight',
    },
    {
      id: 'droneDrop',
      question: {
        vi: 'Drone phải thả từ độ cao nào để kiện hàng rơi trúng tấm đích?',
        en: 'From what height must the drone let go to hit the mat?',
      },
      answer: 'target_height',
    },
    {
      id: 'tableEdge',
      question: {
        vi: 'Viên bi rời mép bàn nhanh hơn thì rơi cách chân bàn xa thêm bao nhiêu?',
        en: 'How much farther from the table does a faster ball land?',
      },
      answer: 'range_gain',
    },
  ],
  obliqueProjectile: [
    {
      id: 'obliqueProjectile',
      question: {
        vi: 'Góc ném nào cho tầm xa lớn nhất?',
        en: 'Which launch angle gives the longest range?',
      },
      answer: 'best_angle',
    },
    {
      id: 'shotPut',
      question: {
        vi: 'Ném tạ từ ngang vai: 45° có còn là góc ném xa nhất không?',
        en: 'A shot leaves the hand at shoulder height: is 45° still the best angle?',
      },
      answer: 'best_angle',
    },
    {
      id: 'basketShot',
      question: {
        vi: 'Ném nhanh bao nhiêu thì bóng đi xuống qua vành rổ?',
        en: 'How fast must the ball be thrown to come down through the rim?',
      },
      answer: 'basket_required_speed',
    },
    {
      id: 'basketShotDrag',
      question: {
        vi: 'Có sức cản không khí, bóng có vào rổ không? Nếu hụt thì hụt bao xa?',
        en: 'With air drag, does the ball go in? If not, by how much does it miss?',
      },
      answer: 'basket_result',
    },
  ],
  freeFall: [
    {
      id: 'freeFall',
      question: {
        vi: 'Rơi từ độ cao này, vật chạm đất sau bao lâu và nhanh đến đâu?',
        en: 'From this height, how long is the fall and how fast is the landing?',
      },
      answer: 'time_of_flight',
    },
    {
      id: 'gravityTiming',
      question: {
        vi: 'Đặt cổng quang ở đây thì g đo được có thể sai bao nhiêu?',
        en: 'With the light gate here, how far off can the measured g be?',
      },
      answer: 'max_deviation',
    },
    // A table-tennis ball from 8 m: in air it lands a quarter of a second after the one in vacuum.
    {
      id: 'fluidFall',
      name: { vi: 'Không khí và chân không', en: 'Air and vacuum' },
      params: { fluid: 0, m: 0.0027, r: 0.02, cd: 0.47, H: 8 },
      question: {
        vi: 'Không khí làm quả bóng bàn rơi chậm hơn bao nhiêu?',
        en: 'How much does the air slow a falling table-tennis ball?',
      },
      answer: 'vacuum_delay',
    },
    {
      id: 'reactionRuler',
      question: {
        vi: 'Bắt được thước ở vạch này thì thời gian phản xạ là bao lâu?',
        en: 'Caught at this mark, how long was the reaction time?',
      },
      answer: 'reaction_time',
    },
    {
      id: 'fallMarker',
      question: {
        vi: 'Đoạn rơi nào mất nhiều thời gian hơn, trên hay dưới vạch, hay bằng nhau?',
        en: 'Which part of the fall takes longer, above or below the line, or are they equal?',
      },
      answer: 'longer_part',
    },
    {
      id: 'twinDrop',
      params: { h1: 8, h2: 8, m1: 4, m2: 7 },
      question: {
        vi: 'Quả tạ nặng hơn có chạm đất trước không?',
        en: 'Does the heavier shot land first?',
      },
      answer: 'arrival_gap',
    },
  ],
  fluidFall: [
    {
      id: 'fluidFall',
      name: { vi: 'Rơi trong chất lưu', en: 'Falling in a fluid' },
      question: {
        vi: 'Vì sao vật rơi trong không khí hay trong nước không nhanh mãi?',
        en: 'Why does a body falling through air or water stop speeding up?',
      },
      answer: 'vt',
    },
    {
      id: 'ballRise',
      question: {
        vi: 'Vì sao quả bóng nổi lên mà không nhanh mãi?',
        en: 'Why does the rising ball stop speeding up?',
      },
      answer: 'terminal_speed',
    },
    {
      id: 'kiteBalance',
      question: {
        vi: 'Lực nâng có bằng trọng lượng của diều không?',
        en: 'Is the lift equal to the kite’s weight?',
      },
      answer: 'lift_weight_ratio',
    },
  ],
  workPower: [
    {
      id: 'workPower',
      question: {
        vi: 'Lực kéo sinh bao nhiêu công, và bao nhiêu phần trong đó là có ích?',
        en: 'How much work does the pull do, and how much of it is useful?',
      },
      answer: 'H',
    },
    {
      id: 'rampWinch',
      params: { L: 3, m: 40, mu: 0.3, v: 0.4 },
      question: {
        vi: 'Dốc thoải hơn thì kéo nhẹ hơn, nhưng có đỡ tốn công không?',
        en: 'A gentler ramp needs a smaller pull, but does it save work?',
      },
      answer: 'work_pull',
    },
  ],
  collisions: [
    {
      id: 'collisions',
      question: {
        vi: 'Sau va chạm, mỗi vật chuyển động nhanh chậm ra sao, và động năng có mất đi không?',
        en: 'After the collision, how fast does each ball move, and is any kinetic energy lost?',
      },
      answer: 'ke_lost',
    },
    {
      id: 'airTrack',
      params: { m1: 0.4, m2: 0.2, v1: 0.45, e: 0, tau: 0.001 },
      question: {
        vi: 'Đo bằng cổng quang: tổng động lượng trước và sau va chạm có bằng nhau không, lệch bao nhiêu?',
        en: 'Measured with light gates: is the total momentum the same before and after, and how far off is it?',
      },
      answer: 'deviation',
    },
    // Newton's third law keeps this one (SUB_SIMS): here it only answers another question.
    {
      id: 'springLauncher',
      name: { vi: 'Bệ phóng lò xo', en: 'Spring launcher' },
      params: { m1: 1, m2: 2, k: 20, d: 0.1 },
      question: {
        vi: 'Ban đầu hai xe đứng yên: sau khi lò xo bung, tổng động lượng bằng bao nhiêu?',
        en: 'Both carts start at rest: after the spring opens, what is the total momentum?',
      },
      answer: 'momentum_after',
    },
  ],
};

/** The simulations of a lesson (none when it has only its own). */
export function lessonSims(lesson: string): readonly LessonSim[] {
  // A file may name any lesson, 'constructor' too.
  return (Object.hasOwn(LESSON_SIMS, lesson) && LESSON_SIMS[lesson]) || [];
}

/** Scenes that open only from their lesson's row: not library topics, not choices for the AI. */
const SUB_SIMS: Readonly<Record<string, string>> = {
  goAndReturn: 'uniformMotion',
  catchUp: 'uniformAcceleration',
  ringMeters: 'forceComposition',
  coastingCart: 'newtonLaws',
  cargoTow: 'newtonLaws',
  dumpBed: 'newtonLaws',
  bagSlide: 'newtonLaws',
  springLauncher: 'newtonThirdLaw',
  droneDrop: 'horizontalProjectile',
  tableEdge: 'horizontalProjectile',
  shotPut: 'obliqueProjectile',
  basketShot: 'obliqueProjectile',
  basketShotDrag: 'obliqueProjectile',
  gravityTiming: 'freeFall',
  reactionRuler: 'freeFall',
  fallMarker: 'freeFall',
  twinDrop: 'freeFall',
  ballRise: 'fluidFall',
  kiteBalance: 'fluidFall',
  rampWinch: 'workPower',
  airTrack: 'collisions',
};

/** The library topic a scene belongs to: itself, or the lesson of a simulation in its row. */
export function lessonOf(sceneId: string): string {
  return SUB_SIMS[sceneId] ?? sceneId;
}
