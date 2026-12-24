import * as THREE from 'three';
import type { SceneKit } from '@/biology/view3d/kit';
import { Parts } from '../view3d/props';
import { BASKET_COURT, BASKET_SHOT_DISTANCE } from './variants';

function addSegments(kit: SceneKit, name: string, coordinates: number[], color: string): void {
  const geometry = kit.geometry(new THREE.BufferGeometry());
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(coordinates, 3));
  const lines = new THREE.LineSegments(geometry, kit.own(new THREE.LineBasicMaterial({ color })));
  lines.name = name;
  kit.scene.add(lines);
}

/** Static side-view hoop and ground markings, with one batched mesh per fixed line group. */
export function addBasketCourt3d(kit: SceneKit): void {
  const ringX = BASKET_SHOT_DISTANCE;
  const ringRadius = BASKET_COURT.ringInnerDiameter / 2 + 0.015;
  const ringTube = 0.015;
  const boardX = ringX + BASKET_COURT.backboardBehindRing;
  const boardTop = BASKET_COURT.backboardBottom + BASKET_COURT.backboardHeight;
  const poleX = ringX + BASKET_COURT.poleBehindRing;
  const steel = kit.solid(kit.color('--place-steel'), { roughness: 0.35, metalness: 0.65 });
  const support = new Parts(kit, kit.scene);
  const poleTop = boardTop + BASKET_COURT.poleAboveBoard;
  support.rod(steel, BASKET_COURT.poleRadius, poleTop, [poleX, poleTop / 2, 0]);
  const braceX = poleX - boardX;
  support.rod(
    steel,
    0.045,
    Math.hypot(braceX, 0.42),
    [(poleX + boardX) / 2, boardTop - 0.18, 0],
    [0, 0, -Math.atan2(0.42, braceX)],
  );
  support.done();

  const board = kit.mesh(
    kit.geometry(new THREE.BoxGeometry(1, 1, 1)),
    kit.solid(kit.color('--place-ruler'), { roughness: 0.55 }),
  );
  board.name = 'basket-backboard';
  board.scale.set(
    BASKET_COURT.backboardThickness,
    BASKET_COURT.backboardHeight,
    BASKET_COURT.backboardWidth,
  );
  board.position.set(boardX, BASKET_COURT.backboardBottom + BASKET_COURT.backboardHeight / 2, 0);
  board.castShadow = board.receiveShadow = true;

  const ring = kit.mesh(
    kit.geometry(new THREE.TorusGeometry(ringRadius, ringTube, 8, 48)),
    kit.solid(kit.color('--chart-4'), { roughness: 0.42, metalness: 0.2 }),
  );
  ring.name = 'basket-ring';
  ring.rotation.x = Math.PI / 2;
  ring.position.set(ringX, BASKET_COURT.ringHeight, 0);
  ring.castShadow = true;

  const netLines: number[] = [];
  const around = 12;
  const tiers = [0.2, 0.42];
  const netBottom = BASKET_COURT.ringHeight - BASKET_COURT.netDrop;
  const netRadius = ringRadius * BASKET_COURT.netNarrowing;
  for (let i = 0; i < around; i++) {
    const angle = (2 * Math.PI * i) / around;
    const next = (2 * Math.PI * (i + 1)) / around;
    const topX = ringX + ringRadius * Math.cos(angle);
    const topZ = ringRadius * Math.sin(angle);
    const bottomX = ringX + netRadius * Math.cos(angle);
    const bottomZ = netRadius * Math.sin(angle);
    netLines.push(topX, BASKET_COURT.ringHeight, topZ, bottomX, netBottom, bottomZ);
    for (const share of tiers) {
      const r = ringRadius * (1 - (1 - BASKET_COURT.netNarrowing) * share);
      const y = BASKET_COURT.ringHeight - BASKET_COURT.netDrop * share;
      const aX = ringX + r * Math.cos(angle);
      const aZ = r * Math.sin(angle);
      const bX = ringX + r * Math.cos(next);
      const bZ = r * Math.sin(next);
      netLines.push(aX, y, aZ, bX, y, bZ);
    }
  }
  addSegments(kit, 'basket-net', netLines, kit.color('--text-muted'));

  const groundLines: number[] = [];
  groundLines.push(0, 0.006, -2.5, 0, 0.006, 2.5);
  groundLines.push(
    BASKET_COURT.freeThrowFromEndLine,
    0.006,
    -2.5,
    BASKET_COURT.freeThrowFromEndLine,
    0.006,
    2.5,
  );
  for (let distance = 0; distance <= Math.floor(BASKET_COURT.freeThrowFromEndLine); distance++) {
    const x = distance;
    groundLines.push(x, 0.008, 0.7, x, 0.008, 1.0);
  }
  addSegments(kit, 'basket-court-lines', groundLines, kit.color('--place-ruler'));
}
