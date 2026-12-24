import { lessonSims } from '@/physics/registry';
import { GUIDED_TOPICS } from '@/studio/guided/topics';

/**
 * Which library topics can show a 3D view: the "3D" / "2D" mark on each library row (user
 * request 01/12/2026: "đánh dấu lại các bài 2D và 3D trên các môn để dễ phân biệt"). A topic
 * here has a 3D view somewhere (some open in 2D and offer 3D; a slow computer always gets the 2D
 * picture). A guided lesson is marked as one; every other topic is 2D. `topicView.test.ts` checks the list against the code: the
 * physics scenes' `view3d`, the biology 3D kit's lessons (`BIO3D_LESSONS`) and the catalog.
 */
export const TOPICS_3D: ReadonlySet<string> = new Set([
  // Physics: scenes with a `view3d` (#302) …
  'goAndReturn',
  'catchUp',
  'freeFall',
  'fallMarker',
  'twinDrop',
  'gravityTiming',
  'reactionRuler',
  'fluidFall',
  'ballRise',
  'kiteBalance',
  'ringMeters',
  'stringTension',
  'horizontalProjectile',
  'droneDrop',
  'tableEdge',
  'coastingCart',
  'cargoTow',
  'dumpBed',
  'bagSlide',
  'rampWinch',
  'airTrack',
  'springLauncher',
  'obliqueProjectile',
  'shotPut',
  'basketShot',
  'basketShotDrag',
  'uniformCircularMotion',
  'keplerOrbit',
  'simplePendulum',
  'springPendulum',
  'interference',
  'travellingWave',
  'standingWave',
  'electricField',
  'electricPotential',
  'capacitor',
  'electricCurrent',
  // … and modules drawn with the 3D kit.
  'emWave',
  'magneticForce',
  'induction',
  'heatAndPhase',
  'idealGas',
  'nucleus',
  'radioactivity',
  // Chemistry: the kit (`atomComposition`, `orbitals`, `hydrocarbons`) and the three.js viewers
  // (molecule viewer, reaction mechanisms, crystal cells, complex structures).
  'atomComposition',
  'orbitals',
  'molecule3d',
  'vsepr',
  'bondPolarity',
  'reactionLibrary',
  'hydrocarbons',
  'crystalStructure',
  'complexStructure',
  // Biology: dedicated 3D modules with their own store …
  'mitosis',
  'meiosis',
  'centralDogma',
  'pointMutation',
  'mendel',
  'michaelisMenten',
  'diffusionOsmosis',
  // … and the 3D kit's lessons.
  'hardyWeinberg',
  'geneticDrift',
  'logisticGrowth',
  'lotkaVolterra',
  'cellStructure',
  'cellToDna',
  'biomolecules',
  'virusStructure',
  'lacOperon',
  'sexLinkage',
  'geneLinkage',
  'chromosomeMutation',
]);

export type TopicView = '2d' | '3d' | 'guided';

const GUIDED: ReadonlySet<string> = new Set(GUIDED_TOPICS);

/** A lesson with a row of simulations is 3D as soon as one of them is. */
export const topicView = (topicId: string): TopicView =>
  TOPICS_3D.has(topicId) || lessonSims(topicId).some((s) => TOPICS_3D.has(s.id))
    ? '3d'
    : GUIDED.has(topicId)
      ? 'guided'
      : '2d';
