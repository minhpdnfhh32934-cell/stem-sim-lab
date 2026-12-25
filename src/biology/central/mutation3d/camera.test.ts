import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { viewWindow } from '@/ui/three/frame';
import { measureInsets } from '@/ui/three/insets';
import { mutationModel3d } from './binding';
import { FOV, defaultInsets, frameAspect, mutationFrame, placeMutationCamera } from './camera';
import { LAYOUT, xOf } from './layout';

const CODING = 'TACATGGCTTTCAAAGGCTGGTAAGC';

/** An element at a place of the stage (px). */
function at(el: HTMLElement, left: number, top: number, width: number, height: number) {
  el.getBoundingClientRect = () => new DOMRect(left, top, width, height);
  return el;
}

describe('camera of the point-mutation view', () => {
  it('the strand ends of the overview stay clear of the controls in the corner (finding 538)', () => {
    // The 1366 × 768 window: stage 808 × 471, chips above, two rows of controls at the right.
    const [w, h] = [808, 471];
    const host = at(document.createElement('div'), 0, 0, w, h);
    const hud = document.createElement('div');
    const corner = { left: 611, bottom: 111 };
    for (const [inset, left, top, width, height] of [
      ['top', 16, 13, 458, 27],
      ['corner', corner.left, 13, 181, corner.bottom - 13],
      ['bottom', 16, 351, 776, 108],
    ] as const) {
      const el = at(document.createElement('div'), left, top, width, height);
      el.dataset.inset = inset;
      hud.append(el);
    }
    const m = mutationModel3d(CODING, { kind: 'substitution', pos: 12, base: 'T' });
    const frame = mutationFrame('overview', m, { from: 0, to: CODING.length });
    const insets = measureInsets(host, hud, defaultInsets(h), frameAspect(frame));
    const p = placeMutationCamera(frame, frame, w, h, undefined, insets);
    const v = viewWindow(w, h, insets);
    const camera = new THREE.PerspectiveCamera(FOV, v.fullWidth / v.fullHeight, 0.05, 600);
    camera.setViewOffset(v.fullWidth, v.fullHeight, v.x, v.y, v.width, v.height);
    camera.position.set(...p.position);
    camera.lookAt(...p.target);
    camera.updateMatrixWorld();
    const px = (x: number, y: number) => {
      const q = new THREE.Vector3(x, y, 0).project(camera);
      return { x: ((q.x + 1) / 2) * w, y: ((1 - q.y) / 2) * h };
    };
    const last = xOf(CODING.length - 1);
    for (const y of [LAYOUT.mrnaY.normal + 0.55, LAYOUT.helixY.normal + 1.15]) {
      const end = px(last + 0.75, y);
      // A "3′" is about 12 px wide and 14 px high.
      expect(end.x + 6 < corner.left || end.y - 7 > corner.bottom).toBe(true);
    }
    // Still a large picture: the drawn DNA takes nearly half of the stage's width.
    expect(px(last, LAYOUT.helixY.normal).x - px(0, LAYOUT.helixY.normal).x).toBeGreaterThan(350);
  });
});
