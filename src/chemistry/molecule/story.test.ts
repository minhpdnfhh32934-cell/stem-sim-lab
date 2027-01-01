import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { moleculeById, polarity, MOLECULES, type Molecule } from '../data/molecules';
import { polarityClock, polarityStory, vseprClock, vseprStory } from './clock';
import { dipoleArrow } from './framing';
import { bondPolarity } from './modules';
import { pickAtom, QUICK_MOLECULES, selectMolecule, startTopic, useMoleculeStore } from './store';
import { chain, crowd, moments } from './story';

const mol = (id: string): Molecule => {
  const m = moleculeById(id);
  if (!m) throw new Error(id);
  return m;
};
const opened = useMoleculeStore.getState();
afterEach(() => {
  vseprClock.rest();
  polarityClock.rest();
  useMoleculeStore.setState(opened, true);
});

describe('VSEPR: the pairs spread out (#495)', () => {
  it('start crowded on one side, each in its own place, and end in the molecule', () => {
    for (const id of QUICK_MOLECULES.vsepr) {
      const m = mol(id);
      const c = crowd(m);
      expect(c, id).not.toBeNull();
      if (!c) continue;
      const hub = new THREE.Vector3(...(m.atoms[c.centre]?.xyz ?? [0, 0, 0]));
      const start = [...c.atoms].map(([i, q]) =>
        new THREE.Vector3(...(m.atoms[i]?.xyz ?? [0, 0, 0]))
          .sub(hub)
          .normalize()
          .applyQuaternion(q),
      );
      const gaps = start.flatMap((a, i) => start.slice(i + 1).map((b) => a.angleTo(b)));
      expect(Math.min(...gaps), id).toBeGreaterThan(0.2);
      const mean = start.reduce((s, d) => s.add(d), new THREE.Vector3()).normalize();
      for (const d of start) expect(d.dot(mean), id).toBeGreaterThan(0);
    }
  });

  it('a molecule with several centres has nothing to spread', () => {
    expect(vseprStory('c2h5oh')).toBeNull();
    expect(vseprStory('h2')).toBeNull();
    expect(vseprStory('nh3')).toHaveLength(1);
  });
});

describe('bond polarity: the dipoles are added up (#495)', () => {
  it('the parts are what `polarity` sums, for every molecule of the library', () => {
    for (const m of MOLECULES) {
      const { verdict, vector } = polarity(m);
      if (verdict === 'ion' || verdict === 'unknown') continue;
      const sum = moments(m).reduce((s, p) => s.add(p.v), new THREE.Vector3());
      expect(sum.distanceTo(new THREE.Vector3(...vector)), m.id).toBeLessThan(1e-9);
    }
  });

  it('head to tail they end where the net arrow does, or where they began', () => {
    for (const id of QUICK_MOLECULES.bondPolarity) {
      const m = mol(id);
      const arrows = chain(m);
      arrows.slice(1).forEach((a, i) => {
        expect(a.from.distanceTo(arrows[i]?.to ?? a.to), id).toBeLessThan(1e-9);
      });
      const [first, last] = [arrows[0], arrows.at(-1)];
      if (!first || !last) continue;
      const net = dipoleArrow(m);
      if (net) {
        const tip = net.start.clone().addScaledVector(net.dir, net.length);
        expect(last.to.distanceTo(tip), id).toBeLessThan(1e-6);
      } else expect(last.to.distanceTo(first.from), id).toBeLessThan(0.1);
    }
    expect(chain(mol('co2'))).toHaveLength(2);
    expect(chain(mol('ccl4'))).toHaveLength(4);
  });

  it('H₂ has no dipole to add: one step that says so', () => {
    expect(polarityStory('h2')?.[0]?.text.vi).toContain('ở giữa');
    expect(polarityStory('h2')).toHaveLength(1);
    expect(polarityStory('h2o')).toHaveLength(3);
  });

  it('says only what is drawn: ozone has no leaning pair, ethanol leans only where Δχ ≠ 0', () => {
    const words = (id: string) => polarityStory(id)?.map((s) => s.text.vi) ?? [];
    expect(words('o3')[0]).toContain('Δχ = 0');
    expect(words('o3')[1]).toContain('điện tích hình thức');
    expect(words('c2h5oh')[0]).toContain('Δχ ≠ 0');
    expect(moments(mol('o3')).every((p) => p.bond === null)).toBe(true);
  });
});

describe('their clocks', () => {
  it('open with their own molecule and run to its end', () => {
    startTopic('vsepr');
    vseprClock.open();
    expect(useMoleculeStore.getState()).toMatchObject({ id: 'nh3', lonePairs: true, course: 0 });
    for (let i = 0; i < 60; i++) vseprClock.advance(0.1);
    expect(vseprClock.get()).toMatchObject({ playing: false, at: 1, kind: 'steps' });
    expect(useMoleculeStore.getState().course).toBeNull();
  });

  it('a pick or another molecule leaves the story; a text being searched has none', () => {
    polarityClock.open();
    polarityClock.advance(1);
    pickAtom(0, false);
    expect(useMoleculeStore.getState()).toMatchObject({ atoms: [0], course: null });
    polarityClock.seek(1.5);
    selectMolecule('co2');
    expect(useMoleculeStore.getState().course).toBeNull();
    useMoleculeStore.setState({ query: 'CCO' });
    expect(polarityClock.get()).toBeNull();
    // The next lesson opens on its own molecule, not on that text.
    startTopic('vsepr');
    expect(vseprClock.get()).not.toBeNull();
  });

  it('a file opens on the finished molecule', () => {
    polarityClock.seek(1.5);
    expect(bondPolarity.state?.get()).not.toHaveProperty('course');
    bondPolarity.state?.set({ id: 'hcl' });
    expect(useMoleculeStore.getState()).toMatchObject({ id: 'hcl', course: null });
  });
});
