import type { MessageKey } from '@/app/i18n';
import type { Subject } from '@/app/workspaceStore';
import { hasModule } from '@/modules/registry';
import { hasScene, lessonOf, lessonSims } from '@/physics/registry';

/**
 * Topic catalog shown in the Library (MASTER_PROMPT §6, MVP scope).
 * Contains only names and structure — no scientific data. `status` becomes
 * `available` as each topic is implemented and passes its reference tests.
 */
export type TopicStatus = 'planned' | 'available';

export interface TopicEntry {
  id: string;
  titleKey: MessageKey;
  status: TopicStatus;
}

export interface ChapterEntry {
  id: string;
  titleKey: MessageKey;
  topics: TopicEntry[];
}

const planned = (id: string): TopicEntry => ({
  id,
  titleKey: `topics.${id}` as MessageKey,
  status: hasScene(id) || hasModule(id) ? 'available' : 'planned',
});

const chapter = (id: string, topicIds: string[]): ChapterEntry => ({
  id,
  titleKey: `chapters.${id}` as MessageKey,
  topics: topicIds.map(planned),
});

export const CATALOG: Record<Subject, ChapterEntry[]> = {
  physics: [
    chapter('kinematics', [
      'uniformMotion',
      'uniformAcceleration',
      'freeFall',
      'horizontalProjectile',
      'obliqueProjectile',
    ]),
    chapter('dynamics', [
      'forceComposition',
      'newtonLaws',
      'newtonThirdLaw',
      'stringTension',
      'inclinedPlane',
      'pulley',
      'hookeSpring',
      'fluidFall',
      'torqueBalance',
    ]),
    chapter('fluids', ['liquidPressure']),
    chapter('energyMomentum', ['workPower', 'energyConservation', 'collisions']),
    chapter('oscillations', ['springPendulum', 'simplePendulum', 'forcedOscillation']),
    chapter('circularMotion', ['uniformCircularMotion']),
    chapter('waves', ['travellingWave', 'emWave', 'interference', 'standingWave', 'fourierSeries']),
    chapter('electricField', ['electricField', 'electricPotential', 'capacitor']),
    chapter('dcCircuit', ['electricCurrent', 'dcCircuit']),
    chapter('thermalPhysics', ['matterStructure', 'heatAndPhase']),
    chapter('idealGasChapter', ['gasKinetic', 'idealGas']),
    chapter('magnetismChapter', [
      'magneticField',
      'magneticForce',
      'induction',
      'inductionApplications',
      'electromagneticField',
    ]),
    chapter('nuclearChapter', ['nucleus', 'radioactivity', 'nuclearIndustry']),
    chapter('gravitation', ['keplerOrbit']),
  ],
  chemistry: [
    chapter('atoms', [
      'atomComposition',
      'isotopes',
      'periodicTable',
      'periodTrends',
      'electronConfiguration',
      'bohrModel',
      'orbitals',
    ]),
    chapter('bonds', ['octetRule', 'ionicBond', 'covalentBond', 'intermolecularForces']),
    chapter('molecules', ['molecule3d', 'vsepr', 'bondPolarity']),
    chapter('reactions', ['reactionLibrary', 'equationBalancing', 'redox', 'reactionEnthalpy']),
    chapter('particles', ['collisionTheory', 'maxwellBoltzmann', 'chemicalEquilibrium']),
    chapter('aqueousSolutions', ['aqueousEquilibrium', 'acidBaseTitration']),
    chapter('nitrogenSulfurGroup', ['nitrogenSulfur']),
    chapter('organicBasicsGroup', ['organicBasics', 'organicSeparation']),
    chapter('hydrocarbonGroup', ['hydrocarbons']),
    chapter('halideAlcoholPhenolGroup', ['halideAlcoholPhenol']),
    chapter('carbonylAcidGroup', ['carbonylAcid']),
    chapter('halogenGroup', ['halogens', 'hydrogenHalides']),
    chapter('crystals', ['crystalStructure']),
    chapter('esterLipidGroup', ['esterLipid', 'soapDetergent']),
    chapter('carbohydrateGroup', ['monosaccharides', 'disaccharides', 'polysaccharides']),
    chapter('nitrogenOrganicGroup', ['amine', 'aminoAcidPeptide', 'proteinEnzyme']),
    chapter('polymerGroup', ['polymerBasics', 'polymerMaterials']),
    chapter('cellsElectrolysisGroup', ['electrodePotential', 'electrolysis']),
    chapter('metalsGroup', ['metalProperties', 'metalExtraction', 'alloys', 'corrosion']),
    chapter('sBlockGroup', ['groupIA', 'groupIIA']),
    chapter('transitionGroup', ['transitionMetals', 'complexStructure', 'complexReactions']),
  ],
  biology: [
    chapter('livingWorld', ['levelsOfLife']),
    chapter('cellChemistry', ['cellElements', 'biomolecules']),
    chapter('cell', ['mitosis', 'meiosis', 'cellTechnology']),
    chapter('molecular', [
      'dnaReplication',
      'centralDogma',
      'lacOperon',
      'pointMutation',
      'geneTechnology',
    ]),
    chapter('genetics', [
      'mendel',
      'sexLinkage',
      'geneLinkage',
      'chromosomeMutation',
      'humanGenetics',
      'extranuclearInheritance',
      'genotypeEnvironment',
      'hardyWeinberg',
      'geneticDrift',
    ]),
    chapter('evolutionGroup', ['evolutionEvidence', 'darwinSelection', 'modernSynthesis']),
    chapter('ecology', [
      'ecologicalFactors',
      'logisticGrowth',
      'community',
      'lotkaVolterra',
      'ecosystem',
      'ecosystemEnergy',
      'succession',
      'biosphere',
      'conservation',
      'sustainability',
    ]),
    chapter('cellPhysiology', [
      'michaelisMenten',
      'diffusionOsmosis',
      'cellSignalling',
      'metabolismEnergy',
      'breakdownSynthesis',
    ]),
    chapter('cellStructure', ['cellStructure', 'cellToDna']),
    chapter('microbesViruses', [
      'microbeDiversity',
      'microbeGrowth',
      'microbeApplications',
      'virusStructure',
      'virusDiseases',
    ]),
    chapter('organismMetabolismGroup', [
      'organismMetabolism',
      'plantWaterMinerals',
      'plantPhotosynthesis',
      'plantRespiration',
      'animalNutrition',
      'animalRespiration',
      'animalCirculation',
      'immunity',
      'excretionHomeostasis',
    ]),
    chapter('responseGroup', [
      'responseOverview',
      'plantResponse',
      'animalResponse',
      'animalBehaviour',
    ]),
    chapter('growthGroup', ['growthOverview', 'plantGrowth', 'animalGrowth']),
    chapter('reproductionGroup', [
      'reproductionOverview',
      'plantReproduction',
      'animalReproduction',
    ]),
    chapter('integrationGroup', ['bodyIntegration']),
  ],
};

export interface SubSim extends TopicEntry {
  /** Other names a search knows it by, separated by ", ". */
  wordsKey: MessageKey;
}

/**
 * The simulations that open only from a topic's row (#454). They are no topics of the catalog
 * (its tree and counts, the problem reader), but a search must find them. One that also stands in
 * another lesson's row is listed under its own lesson only.
 */
export const subSims = (topicId: string): SubSim[] =>
  lessonSims(topicId)
    .filter(({ id }) => id !== topicId && lessonOf(id) === topicId && hasScene(id))
    .map(({ id }) => ({ ...planned(id), wordsKey: `lessonSims.words.${id}` as MessageKey }));

/**
 * Vietnamese-aware normalisation for search: "Dao động" matches "dao dong", and the older names
 * "ADN", "mARN" find the lessons that write "DNA", "mRNA" as the textbook does.
 */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\badn\b/g, 'dna')
    .replace(/\b([mtr]?)arn\b/g, '$1rna')
    .trim();
}
