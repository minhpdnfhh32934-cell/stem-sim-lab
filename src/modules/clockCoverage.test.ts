import { describe, expect, it } from 'vitest';
import { GUIDED_TOPICS } from '@/studio/guided/topics';
import { loadModule, moduleIds } from './registry';

/** Simulations that stand still on purpose (user decision 24/12/2026, #495), and why. */
const STILL: Record<string, string> = {
  molecule3d: 'vibrations need data the project does not have',
  organicBasics: 'tables and spectra; a moving bond would be made up',
  complexStructure: 'no data on how the ligands arrive',
  biomolecules: 'structures to turn and compare',
  cellElements: 'shares of a whole',
  cellStructure: 'no data on how the organelles move',
};

/** Not on the shared time bar yet: #495, phases 2 to 6. This list only gets shorter. */
const WAITING = new Set<string>([
  'periodicTable',
  'atomComposition',
  'isotopes',
  'periodTrends',
  'redox',
  'reactionEnthalpy',
  'halogens',
  'hydrogenHalides',
  'electronConfiguration',
  'bohrModel',
  'orbitals',
  'vsepr',
  'bondPolarity',
  'reactionLibrary',
  'equationBalancing',
  'acidBaseTitration',
  'aqueousEquilibrium',
  'nitrogenSulfur',
  'hydrocarbons',
  'halideAlcoholPhenol',
  'carbonylAcid',
  'maxwellBoltzmann',
  'collisionTheory',
  'chemicalEquilibrium',
  'mitosis',
  'meiosis',
  'centralDogma',
  'pointMutation',
  'mendel',
  'hardyWeinberg',
  'geneticDrift',
  'logisticGrowth',
  'lotkaVolterra',
  'michaelisMenten',
  'diffusionOsmosis',
  'cellToDna',
  'lacOperon',
  'sexLinkage',
  'geneLinkage',
  'chromosomeMutation',
  'evolutionEvidence',
  'ecologicalFactors',
  'ecosystemEnergy',
  'virusStructure',
  'crystalStructure',
  'octetRule',
  'ionicBond',
  'covalentBond',
  'intermolecularForces',
  'fourierSeries',
  'emWave',
  'heatAndPhase',
  'idealGas',
  'magneticForce',
  'nucleus',
  'esterLipid',
  'amine',
  'aminoAcidPeptide',
  'electrodePotential',
  'metalProperties',
  'groupIA',
  'groupIIA',
  'transitionMetals',
  'complexReactions',
]);

const guided = new Set<string>(GUIDED_TOPICS);
const ids = moduleIds().filter((id) => !guided.has(id));

describe('every module moves, or says why it stands still (#495)', () => {
  it('has a clock, a reason, or a place in the waiting list', async () => {
    const missing: string[] = [];
    const done: string[] = [];
    for (const id of ids) {
      const { clock } = await loadModule(id);
      if (clock) {
        if (id in STILL || WAITING.has(id)) done.push(id);
      } else if (!(id in STILL) && !WAITING.has(id)) missing.push(id);
    }
    expect(missing).toEqual([]);
    expect(done, 'has a clock now: take it off the lists').toEqual([]);
    expect(
      Object.keys(STILL)
        .concat([...WAITING])
        .filter((id) => !ids.includes(id)),
    ).toEqual([]);
  }, 60_000);

  it('a clock moves the lesson and gives back what it was told; only a law in time shows a time', async () => {
    for (const id of ids) {
      const { clock, state } = await loadModule(id);
      if (!clock) continue;
      const before = clock.get();
      if (!before) continue;
      const keys = Object.keys(state?.get() ?? {});
      const middle = before.from + (before.to - before.from) / 2;
      clock.seek(middle);
      const now = clock.get();
      expect(Math.abs((now?.at ?? NaN) - middle), id).toBeLessThan((before.to - before.from) / 50);
      expect(Object.keys(state?.get() ?? {}), id).toEqual(keys);
      if (before.kind !== 'time')
        for (const text of [now?.text.vi, now?.text.en])
          expect(text, id).not.toMatch(/\d\s*(s|ms|min|h|giây|phút|giờ)(?![\p{L}])/u);
      clock.seek(before.at);
    }
  }, 60_000);
});
