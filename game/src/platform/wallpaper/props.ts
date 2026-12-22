import * as THREE from 'three';

/*
 * What the two hold (Phase W-4; Minh's since Phú 2026-11-30): Minh's Rubik's cube, turned a layer
 * at a time, and the sheet he folds into a paper dart and throws; Khoa's black card, metal, with a
 * gold chip and its own mark (no real bank's), plus the hologram it throws by night. Made at real
 * size (m). The card is a group whose origin is where the hand holds it; the cube and the paper
 * are placed by the cast, about their middles.
 */

export interface Prop {
  readonly group: THREE.Group;
  /** The part that spins or flips in the fingers. */
  readonly turn: THREE.Object3D;
  /** 0 day … 1 night: the card's hologram. */
  setNight(night: number, time: number): void;
  dispose(): void;
}

/** One cubie's place (m): the cube 57 mm across. */
const CUBIE = 0.019;
/** The stickers' colours by the face they start on: +x, −x, +y, −y, +z, −z. */
const FACES = ['#c8102e', '#ff6a13', '#f4f4f0', '#ffd500', '#009b48', '#0046ad'] as const;
const AXES = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, 0, 1),
] as const;
/** A quarter turn of a layer: its axis (0 x, 1 y, 2 z), the layer (−1, 0, 1), the way (±1). */
type Move = readonly [0 | 1 | 2, -1 | 0 | 1, 1 | -1];
/** How the cube comes out mixed; he undoes it move by move, the last first. */
const SCRAMBLE: readonly Move[] = [
  [0, 1, 1],
  [1, 1, -1],
  [2, 1, 1],
  [0, -1, -1],
  [1, -1, 1],
  [2, -1, -1],
  [0, 1, -1],
  [1, 1, 1],
];

export interface Cube {
  readonly group: THREE.Group;
  /**
   * The cube `k` of the way through its solve: 0 as it comes out (mixed) … 1 solved; between, a
   * layer turning (each undoing turn over the first 60 % of its share, then a pause).
   */
  solve(k: number): void;
  /** Where cubie `i` is now on the grid (x, y, z each −1, 0 or 1) and how it is turned. */
  place(i: number): { at: [number, number, number]; turned: THREE.Quaternion };
  dispose(): void;
}

export function rubikCube(): Cube {
  const group = new THREE.Group();
  const homes: [number, number, number][] = [];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) if (x || y || z) homes.push([x, y, z]);
  const n = homes.length;
  const plastic = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.45 });
  const gloss = new THREE.MeshStandardMaterial({ roughness: 0.32 });
  const bodies = new THREE.InstancedMesh(
    new THREE.BoxGeometry(CUBIE * 0.96, CUBIE * 0.96, CUBIE * 0.96),
    plastic,
    n,
  );
  // A sticker on each face of a cubie that is outside when the cube is solved.
  const stickerOf: { cubie: number; local: THREE.Matrix4 }[] = [];
  const colour = new THREE.Color();
  const colours: THREE.Color[] = [];
  for (const [i, home] of homes.entries()) {
    for (const a of [0, 1, 2] as const) {
      const s = home[a];
      if (s === 0) continue;
      const normal = AXES[a].clone().multiplyScalar(s);
      stickerOf.push({
        cubie: i,
        local: new THREE.Matrix4().compose(
          normal.clone().multiplyScalar(CUBIE * 0.48 + 0.0003),
          new THREE.Quaternion().setFromUnitVectors(AXES[2], normal),
          new THREE.Vector3(1, 1, 1),
        ),
      });
      colours.push(new THREE.Color(FACES[a * 2 + (s > 0 ? 0 : 1)]));
    }
  }
  const stickers = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(CUBIE * 0.82, CUBIE * 0.82),
    gloss,
    stickerOf.length,
  );
  for (const [j, c] of colours.entries()) stickers.setColorAt(j, colour.copy(c));
  bodies.castShadow = true;
  // (The instances move inside the cube's 3 cm: never culled by a stale bound.)
  bodies.frustumCulled = stickers.frustumCulled = false;
  group.add(bodies, stickers);

  const at = new Int8Array(n * 3);
  const turned = homes.map(() => new THREE.Quaternion());
  const quarter = new THREE.Quaternion();
  const matrices = homes.map(() => new THREE.Matrix4());
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const tmp = new THREE.Matrix4();
  let shown = -1;
  /** The cubies of a layer a quarter round its axis (their places stay on the grid). */
  const quarterTurn = (axis: 0 | 1 | 2, layer: number, way: number) => {
    quarter.setFromAxisAngle(AXES[axis], (way * Math.PI) / 2);
    const b = (axis + 1) % 3;
    const c = (axis + 2) % 3;
    for (let i = 0; i < n; i++) {
      if (at[i * 3 + axis] !== layer) continue;
      const u = at[i * 3 + b] ?? 0;
      const v = at[i * 3 + c] ?? 0;
      at[i * 3 + b] = -way * v;
      at[i * 3 + c] = way * u;
      turned[i]?.premultiply(quarter);
    }
  };

  const cube: Cube = {
    group,
    solve(k) {
      if (k === shown) return;
      shown = k;
      for (const [i, home] of homes.entries()) {
        at.set(home, i * 3);
        turned[i]?.identity();
      }
      for (const [axis, layer, way] of SCRAMBLE) quarterTurn(axis, layer, way);
      const moves = SCRAMBLE.length;
      const done = Math.min(moves, Math.max(0, k) * moves);
      const whole = Math.floor(done);
      for (let j = 0; j < whole; j++) {
        const m = SCRAMBLE[moves - 1 - j];
        if (m) quarterTurn(m[0], m[1], -m[2]);
      }
      // The undoing turn under way.
      const next = whole < moves ? SCRAMBLE[moves - 1 - whole] : undefined;
      const f = next ? smooth01((done - whole) / 0.6) : 0;
      if (next) quarter.setFromAxisAngle(AXES[next[0]], (-next[2] * f * Math.PI) / 2);
      for (let i = 0; i < n; i++) {
        p.set(at[i * 3] ?? 0, at[i * 3 + 1] ?? 0, at[i * 3 + 2] ?? 0).multiplyScalar(CUBIE);
        q.copy(turned[i] ?? q.identity());
        if (next && f > 0 && at[i * 3 + next[0]] === next[1]) {
          p.applyQuaternion(quarter);
          q.premultiply(quarter);
        }
        const m = matrices[i];
        if (!m) continue;
        m.compose(p, q, one);
        bodies.setMatrixAt(i, m);
      }
      for (const [j, s] of stickerOf.entries()) {
        const m = matrices[s.cubie];
        if (m) stickers.setMatrixAt(j, tmp.multiplyMatrices(m, s.local));
      }
      bodies.instanceMatrix.needsUpdate = true;
      stickers.instanceMatrix.needsUpdate = true;
    },
    place: (i) => ({
      at: [at[i * 3] ?? 0, at[i * 3 + 1] ?? 0, at[i * 3 + 2] ?? 0],
      turned: (turned[i] ?? new THREE.Quaternion()).clone(),
    }),
    dispose: () => {
      bodies.geometry.dispose();
      stickers.geometry.dispose();
      bodies.dispose();
      stickers.dispose();
      plastic.dispose();
      gloss.dispose();
    },
  };
  cube.solve(0);
  return cube;
}

/** A sheet of A4 (m). */
const SHEET = { w: 0.21, l: 0.297 } as const;
/** How far out from the centre crease the wings are folded at the tail (m): the keel's depth. */
const KEEL = 0.03;

export interface Paper {
  readonly group: THREE.Group;
  /**
   * Folded `k` of the way: 0 a flat sheet (level, its nose towards −z) … 1 a paper dart (nose −z,
   * the wings on top, the keel below). Its front corners fold in first, then it folds in half along
   * its middle, then each wing folds out from the keel.
   */
  fold(k: number): void;
  /**
   * Where a corner of its left half is now (local; `side` 1 the right's): `front` the front corner
   * (folded in first), `rear` the rear one (a wing's tip in the end).
   */
  corner(which: 'front' | 'rear', side: -1 | 1, out: THREE.Vector3): THREE.Vector3;
  setNight(night: number): void;
  dispose(): void;
}

export function paperDart(): Paper {
  const { w, l } = SHEET;
  // The sheet's left half, flat (y 0): the nose's middle, the tail's middle, where the wing's fold
  // meets the tail, the rear corner, where the front corner's fold meets the side (taking the corner
  // in just past the wing's fold) and the front corner.
  const N = new THREE.Vector3(0, 0, -l / 2);
  const C = new THREE.Vector3(0, 0, l / 2);
  const D = new THREE.Vector3(-KEEL, 0, l / 2);
  const T = new THREE.Vector3(-w / 2, 0, l / 2);
  const S = new THREE.Vector3(-w / 2, 0, -l / 2 + w / (2 * Math.SQRT2));
  const A = new THREE.Vector3(-w / 2, 0, -l / 2);
  const KEEL_PART = 0;
  const WING = 1;
  const FLAP = 2;
  /** The left half's triangles: the keel, the wing (two), the folded-in corner. */
  const triangles: readonly (readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3, number])[] = [
    [N, C, D, KEEL_PART],
    [N, D, T, WING],
    [N, T, S, WING],
    [N, S, A, FLAP],
  ];
  const count = triangles.length * 2 * 3;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(positions, 3);
  const normal = new THREE.BufferAttribute(normals, 3);
  position.setUsage(THREE.DynamicDrawUsage);
  normal.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), l * 0.6);
  const material = new THREE.MeshStandardMaterial({
    color: '#f3f0e8',
    roughness: 0.92,
    side: THREE.DoubleSide,
    emissive: '#ffffff',
    emissiveIntensity: 0,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  const group = new THREE.Group();
  group.add(mesh);

  // This fold's turns (worked out in `fold`), and scratch.
  const flapAxis = new THREE.Vector3().subVectors(S, N).normalize();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const wingAxis = new THREE.Vector3();
  const turns = { flap: 0, lift: 0, half: 0, wing: 0 };
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  let shown = -1;
  let i = 0;
  /** Writes a corner of the triangle being made, with its face's normal (in e1). */
  const write = (v: THREE.Vector3) => {
    positions[i] = v.x;
    positions[i + 1] = v.y;
    positions[i + 2] = v.z;
    normals[i] = e1.x;
    normals[i + 1] = e1.y;
    normals[i + 2] = e1.z;
    i += 3;
  };

  /** Where a point of the flat left half goes, as part of `region`, at this fold. */
  const place = (src: THREE.Vector3, region: number, out: THREE.Vector3): THREE.Vector3 => {
    out.copy(src);
    if (region === FLAP) {
      // The corner up and over its fold onto the wing (lifted off it a little: no flicker).
      out.sub(N).applyAxisAngle(flapAxis, turns.flap).add(N);
      out.y += turns.lift;
    }
    // In half: the left half up about the centre crease (open a little: the halves apart).
    out.applyAxisAngle(zAxis, turns.half);
    // The wing out from the keel about its fold, a little short of level.
    if (region !== KEEL_PART) out.sub(N).applyAxisAngle(wingAxis, turns.wing).add(N);
    return out;
  };

  return {
    group,
    fold(k) {
      if (k === shown) return;
      shown = k;
      const s1 = smooth01(k / 0.3);
      const s2 = smooth01((k - 0.35) / 0.3);
      const s3 = smooth01((k - 0.68) / 0.32);
      turns.flap = -Math.PI * s1;
      turns.lift = 0.0006 * s1;
      turns.half = -(Math.PI / 2 - 0.05) * s2;
      turns.wing = (Math.PI / 2 - 0.12) * s3;
      wingAxis.copy(D).applyAxisAngle(zAxis, turns.half).sub(N).normalize();
      i = 0;
      for (let side = -1; side <= 1; side += 2) {
        for (const [p0, p1, p2, region] of triangles) {
          place(p0, region, a);
          place(p1, region, b);
          place(p2, region, c);
          if (side > 0) {
            // The right half: the left's mirror.
            a.x = -a.x;
            b.x = -b.x;
            c.x = -c.x;
          }
          e1.subVectors(b, a);
          e2.subVectors(c, a);
          e1.cross(e2).normalize();
          write(a);
          write(b);
          write(c);
        }
      }
      position.needsUpdate = true;
      normal.needsUpdate = true;
    },
    corner(which, side, out) {
      place(which === 'front' ? A : T, which === 'front' ? FLAP : WING, out);
      if (side > 0) out.x = -out.x;
      return out;
    },
    setNight(night) {
      // A little light of its own by night (white paper against the dark city).
      material.emissiveIntensity = 0.12 * night;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * The FPT school's mark for Minh's uniform (Phú 2026-11-30): three slanted blocks, blue, orange
 * and green, with "F", "P", "T" in white; worn very small.
 */
export function fptMark(): THREE.Texture {
  const [c, g] = canvas(192, 64);
  const blocks = ['#0b62b0', '#f26f21', '#1aa64b'] as const;
  for (const [i, colour] of blocks.entries()) {
    const x = 8 + i * 60;
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(x + 12, 4);
    g.lineTo(x + 60, 4);
    g.lineTo(x + 48, 60);
    g.lineTo(x, 60);
    g.closePath();
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = 'bold 44px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText('FPT'[i] ?? '', x + 30, 49);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const smooth01 = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export function blackCard(): Prop {
  const group = new THREE.Group();
  const turn = new THREE.Group();
  group.add(turn);
  const face = cardFace();
  const metal = new THREE.MeshStandardMaterial({
    color: '#141519',
    metalness: 0.75,
    roughness: 0.28,
  });
  const front = new THREE.MeshStandardMaterial({ map: face, metalness: 0.7, roughness: 0.3 });
  // 85.6 × 54 mm, 0.8 mm thick; its face towards +x (the palm's side), held by its end.
  const card = new THREE.Mesh(new THREE.BoxGeometry(0.0008, 0.0856, 0.054), [
    front,
    metal,
    metal,
    metal,
    metal,
    metal,
  ]);
  card.position.y = -0.03;
  card.castShadow = true;
  turn.add(card);
  // The hologram by night: a pane of light over the card, flickering.
  const holoMap = hologram();
  const holoMaterial = new THREE.MeshBasicMaterial({
    map: holoMap,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const holo = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.1), holoMaterial);
  holo.position.set(0.06, -0.04, 0);
  holo.rotation.y = Math.PI / 2;
  holo.visible = false;
  group.add(holo);
  return {
    group,
    turn,
    setNight: (night, time) => {
      holo.visible = night > 0.02;
      holoMaterial.opacity = night * (0.75 + 0.15 * Math.sin(time * 31) + 0.1 * Math.sin(time * 7));
    },
    dispose: () => {
      card.geometry.dispose();
      holo.geometry.dispose();
      for (const m of [metal, front, holoMaterial]) m.dispose();
      face.dispose();
      holoMap.dispose();
    },
  };
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('no 2D canvas for the props');
  return [c, g];
}

/** The card's face: brushed black, a gold chip, the contactless mark, "SIMLAB BLACK". */
function cardFace(): THREE.CanvasTexture {
  // The face's u runs along the card's 54 mm (z), v along its 85.6 mm (y): a portrait card.
  const [c, g] = canvas(256, 406);
  g.fillStyle = '#121317';
  g.fillRect(0, 0, 256, 406);
  for (let y = 0; y < 406; y += 2) {
    g.fillStyle = `rgba(255,255,255,${0.012 + 0.012 * Math.sin(y * 0.7)})`;
    g.fillRect(0, y, 256, 1);
  }
  g.fillStyle = '#c9a24e';
  g.fillRect(150, 70, 56, 44);
  g.strokeStyle = '#8a6a2a';
  g.lineWidth = 2;
  g.strokeRect(150, 70, 56, 44);
  g.beginPath();
  g.moveTo(178, 70);
  g.lineTo(178, 114);
  g.moveTo(150, 92);
  g.lineTo(206, 92);
  g.stroke();
  g.strokeStyle = '#7d8086';
  g.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.arc(70, 92, 10 + i * 9, -0.7, 0.7);
    g.stroke();
  }
  g.save();
  g.translate(128, 300);
  g.rotate(-Math.PI / 2);
  g.fillStyle = '#9a9ea6';
  g.font = 'bold 30px "Segoe UI", Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText('SIMLAB', 0, -10);
  g.font = '20px "Segoe UI", Arial, sans-serif';
  g.fillText('B L A C K', 0, 22);
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The hologram: a frame, the mark, a balance that never ends, bars. */
function hologram(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 320);
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 320);
  g.strokeStyle = '#4ff3ff';
  g.lineWidth = 4;
  g.strokeRect(10, 10, 492, 300);
  g.fillStyle = '#4ff3ff';
  g.font = 'bold 44px "Segoe UI", Arial, sans-serif';
  g.fillText('SIMLAB · BLACK', 34, 70);
  g.font = 'bold 72px "Segoe UI", Arial, sans-serif';
  g.fillStyle = '#ff5ce1';
  g.fillText('∞ ₫', 34, 170);
  g.fillStyle = '#4ff3ff';
  for (let i = 0; i < 12; i++)
    g.fillRect(34 + i * 38, 290 - (20 + ((i * 37) % 70)), 24, 20 + ((i * 37) % 70));
  for (let y = 0; y < 320; y += 4) {
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, y, 512, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
