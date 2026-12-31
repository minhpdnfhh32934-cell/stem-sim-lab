import { create } from 'zustand';

import type { Told } from '@/biology/storyClock';
import { openWith } from '@/modules/clock';
import type { FunctionalGroup } from './groups';

export type MoleculeTopic = 'molecule3d' | 'vsepr' | 'bondPolarity';

/** `course`: the place in the story of the VSEPR or the polarity lesson (null: its end). */
export interface MoleculeState extends Told {
  id: string;
  /** Picked atoms (up to 3: distance with 2, angle with 3). */
  atoms: number[];
  bond: number | null;
  lonePairs: boolean;
  labels: boolean;
  dipole: boolean;
  query: string;
  /** Functional group chosen in "Lọc theo nhóm chức" (Phân tử 3D), or none. */
  group: FunctionalGroup | null;
}

export const useMoleculeStore = create<MoleculeState>()(() => ({
  id: 'h2o',
  atoms: [],
  bond: null,
  lonePairs: false,
  labels: true,
  dipole: false,
  query: '',
  group: null,
  course: null,
}));

/** Topic-specific defaults when a molecule topic opens. */
function configureFor(topic: MoleculeTopic): void {
  useMoleculeStore.setState({
    atoms: [],
    bond: null,
    lonePairs: topic === 'vsepr',
    dipole: topic === 'bondPolarity',
    // A text searched in the lesson before would stand in front of this one's molecule.
    query: '',
    course: null,
  });
}

export function selectMolecule(id: string): void {
  useMoleculeStore.setState({ id, atoms: [], bond: null, course: null });
}

// What is measured is the finished molecule: a pick leaves the story for its end.
export function pickAtom(i: number, additive: boolean): void {
  const { atoms } = useMoleculeStore.getState();
  if (!additive) {
    useMoleculeStore.setState({
      atoms: atoms.length === 1 && atoms[0] === i ? [] : [i],
      bond: null,
      course: null,
    });
    return;
  }
  const next = atoms.includes(i) ? atoms.filter((a) => a !== i) : [...atoms, i].slice(-3);
  useMoleculeStore.setState({ atoms: next, bond: null, course: null });
}

export function pickBond(b: number): void {
  useMoleculeStore.setState({ bond: b, atoms: [], course: null });
}

/** Molecule to show when a molecule topic opens next (e.g. from the reaction library). */
let pending: string | null = null;
export function requestMolecule(id: string): void {
  pending = id;
}
function consumePendingMolecule(): string | null {
  const p = pending;
  pending = null;
  return p;
}

const START: Record<MoleculeTopic, string> = {
  molecule3d: 'c2h5oh',
  vsepr: 'nh3',
  bondPolarity: 'h2o',
};

/** What a molecule topic opens with: its own molecule, or the one asked for. */
export function startTopic(topic: MoleculeTopic): void {
  openWith(() => {
    configureFor(topic);
    selectMolecule(consumePendingMolecule() ?? START[topic]);
  });
}

/** Molecules offered as quick picks for each topic. */
export const QUICK_MOLECULES: Record<MoleculeTopic, string[]> = {
  molecule3d: ['h2o', 'nh3', 'ch4', 'co2', 'c2h4', 'c2h2', 'c6h6', 'c2h5oh', 'ch3cooh', 'glucose'],
  vsepr: [
    'becl2',
    'co2',
    'bf3',
    'so2',
    'ch4',
    'nh3',
    'h2o',
    'pcl5',
    'sf4',
    'clf3',
    'xef2',
    'sf6',
    'xef4',
  ],
  bondPolarity: [
    'h2',
    'hcl',
    'h2o',
    'co2',
    'nh3',
    'ch4',
    'ccl4',
    'chcl3',
    'bf3',
    'so2',
    'hcn',
    'c2h5oh',
  ],
};
