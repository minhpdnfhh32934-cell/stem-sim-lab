import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { lonePairDirections, moleculeById, type Molecule } from '../data/molecules';
import {
  clearance,
  dipoleArrow,
  frameBetweenChips,
  openingView,
  standing,
  subjectPoints,
} from './framing';
import { QUICK_MOLECULES } from './store';

const mol = (id: string): Molecule => {
  const m = moleculeById(id);
  if (!m) throw new Error(id);
  return m;
};

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

/** A 660 × 460 stage with two rows of chips above and one below. */
function stage(): HTMLElement {
  const view = document.createElement('div');
  view.className = 'chem-view';
  const host = document.createElement('div');
  const chips = document.createElement('div');
  chips.dataset.inset = 'top';
  const footer = document.createElement('div');
  footer.dataset.inset = 'bottom';
  view.append(host, chips, footer);
  Object.defineProperty(host, 'clientWidth', { value: 660 });
  Object.defineProperty(host, 'clientHeight', { value: 460 });
  host.getBoundingClientRect = () => rect(0, 0, 660, 460);
  chips.getBoundingClientRect = () => rect(16, 12, 628, 88);
  footer.getBoundingClientRect = () => rect(16, 422, 600, 26);
  return host;
}

describe('the opening view of a molecule', () => {
  it('NH₃ stands on its three H, the lone pair on top, seen from the side (057)', () => {
    const m = mol('nh3');
    const turn = standing(m);
    const lone = new THREE.Vector3(...(lonePairDirections(m, 0)[0] ?? [0, 0, 0]));
    expect(lone.applyQuaternion(turn).y).toBeGreaterThan(0.95);
    const [n, ...hs] = m.atoms.map((a) => new THREE.Vector3(...a.xyz).applyQuaternion(turn));
    for (const h of hs) expect(h.y).toBeLessThan((n?.y ?? 0) - 0.2);
    expect(openingView(m).y).toBeLessThan(0.3);
  });

  it.each([...new Set(Object.values(QUICK_MOLECULES).flat())].filter((id) => id !== 'glucose'))(
    '%s: no atom or lone pair of the centre hides another',
    (id) => {
      const m = mol(id);
      // XeF₂: one of the three lone pairs round the thick Xe is always partly behind it.
      expect(clearance(m, openingView(m))).toBeGreaterThan(id === 'xef2' ? 0.6 : 0.95);
    },
  );

  it('H₂O with its dipole arrow lies between the two rows of chips (058)', () => {
    const host = stage();
    const m = mol('h2o');
    expect(dipoleArrow(m)?.length).toBeGreaterThan(2);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    const points = subjectPoints(m, { lonePairs: false, dipole: true });
    const { position, target } = frameBetweenChips(camera, host, points, openingView(m));
    camera.position.copy(position);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const ys = points.map((p) => ((1 - p.clone().project(camera).y) / 2) * 460);
    expect(Math.min(...ys)).toBeGreaterThan(100);
    expect(Math.max(...ys)).toBeLessThan(422);
    // … and uses that room.
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(200);
  });
});

it('a bent three-atom molecule shows its V nearly unforeshortened (H₂O)', () => {
  const m = mol('h2o');
  // Lone pairs hidden, as the polarity lesson opens.
  const view = openingView(m, false);
  const turn = standing(m);
  const [o, a, b] = m.atoms.map((x) => new THREE.Vector3(...x.xyz).applyQuaternion(turn));
  const flat = (p: THREE.Vector3) => p.clone().sub(o!).projectOnPlane(view);
  expect((flat(a!).angleTo(flat(b!)) * 180) / Math.PI).toBeGreaterThan(95);
  expect((flat(a!).angleTo(flat(b!)) * 180) / Math.PI).toBeLessThan(115);
});
