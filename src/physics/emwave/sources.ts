/**
 * What can send such a wave, for the band the lesson's λ lies in (three.js, on the 3D scene kit): a
 * simple model on a stand, its beam along +x with E⃗ upright. Examples only, not to the scale of
 * λ. The part of the wave that is drawn lies far from the source, where the wave is plane.
 */
import * as THREE from 'three';
import type { LocalizedText } from '@/core/data/dataset';
import { NEUTRAL, type SceneKit, type Vec3 } from '@/biology/view3d/kit';
import { Built, bevelledBox } from '../magnetic/bench';
import { withRim } from '@/ui/three/materials';
import { canvasOf, printed } from '../view3d/props';
import { bandsOf, type BandId } from './model';

const L = (vi: string, en: string): LocalizedText => ({ vi, en });

/** The names of the examples (review_status pending). */
export const SOURCE_NAMES: Record<BandId, LocalizedText> = {
  radio: L('Ví dụ nguồn phát: ăng-ten', 'Example source: an aerial'),
  microwave: L('Ví dụ nguồn phát: loa vi ba', 'Example source: a microwave horn'),
  ir: L('Ví dụ nguồn phát: đèn hồng ngoại', 'Example source: an infrared lamp'),
  visible: L('Ví dụ nguồn phát: bóng đèn', 'Example source: a light bulb'),
  uv: L('Ví dụ nguồn phát: đèn hơi thủy ngân', 'Example source: a mercury lamp'),
  xray: L('Ví dụ nguồn phát: ống tia X', 'Example source: an X-ray tube'),
  gamma: L('Ví dụ nguồn phát: chất phóng xạ', 'Example source: a radioactive material'),
};

const FIRST: readonly BandId[] = ['microwave', 'radio', 'visible', 'ir', 'xray', 'uv', 'gamma'];

/**
 * The shortest wavelength (m) an example sends, where its band goes on below it: the 185 nm line of
 * mercury, and gamma rays of about 12 MeV (a radioactive nucleus sends a few MeV at most).
 * TODO source, docs/DATA_REVIEW.md R3D-emWave.
 */
const SHORTEST: Partial<Record<BandId, number>> = { uv: 1.85e-7, gamma: 1e-13 };

/**
 * The band whose source stands beside the wave, null where the example sends no such wave. Where
 * bands overlap: microwaves before radio, light one can see before infrared and ultraviolet, X-rays
 * before gamma and before ultraviolet.
 */
export function sourceBand(lambda: number): BandId | null {
  const on = bandsOf(lambda).map((b) => b.id);
  const id = FIRST.find((b) => on.includes(b));
  return id && lambda >= (SHORTEST[id] ?? 0) * (1 - 1e-12) ? id : null;
}

interface Kind {
  kit: SceneKit;
  b: Built;
  group: THREE.Group;
  /** Height of what it stands on, under the beam. */
  floor: number;
  mat: ReturnType<typeof materials>;
}

function materials(kit: SceneKit) {
  const solid = (token: string, roughness: number, metalness = 0) =>
    kit.solid(kit.color(token), { roughness, metalness });
  return {
    metal: solid('--place-steel', 0.28, 0.9),
    shell: solid('--place-steel', 0.5, 0.1),
    dark: solid('--place-ink', 0.45, 0.1),
    copper: solid('--place-coil', 0.3, 0.9),
    brass: solid('--place-brass', 0.3, 0.9),
    red: solid('--place-paint', 0.4),
  };
}

/** A part that shines by itself. Without a halo: bloom would wash out the light stage around it. */
function shining(kit: SceneKit, color: string, strength = 1): THREE.MeshStandardMaterial {
  return kit.own(
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.85 * strength,
      roughness: 0.35,
    }),
  );
}

/** A round foot and a post up to the height `top`. */
function stand({ b, floor, mat }: Kind, top: number, x = 0): void {
  b.rod(mat.dark, 0.36, 0.09, [x, floor + 0.045, 0], [0, 0, 0], 0.32, 40);
  b.rod(mat.metal, 0.045, top - floor, [x, (top + floor) / 2, 0], [0, 0, 0], 0.045, 18);
}

/** A half-wave aerial, upright: E⃗ of its wave lies along it. */
function aerial(k: Kind): void {
  const { b, floor, mat } = k;
  stand(k, 0, -0.42);
  b.bar(mat.metal, 0.035, [-0.42, 0, 0], [0, 0, 0], 14);
  b.rod(mat.dark, 0.085, 0.16, [0, 0, 0], [0, 0, 0], 0.085, 24);
  for (const s of [-1, 1]) {
    b.rod(mat.copper, 0.036, 0.92, [0, s * 0.54, 0], [0, 0, 0], 0.036, 18);
    b.add(mat.copper, new THREE.SphereGeometry(0.052, 16, 12), [0, s * 1, 0]);
  }
  // The transmitter at the foot, its cable up the post.
  b.box(mat.shell, [0.62, 0.42, 0.5], [-0.42, floor + 0.3, 0.02], 0.03);
  b.box(mat.dark, [0.5, 0.3, 0.02], [-0.42, floor + 0.3, 0.275]);
  for (const x of [-0.55, -0.42, -0.29])
    b.rod(mat.brass, 0.035, 0.04, [x, floor + 0.25, 0.3], [Math.PI / 2, 0, 0], 0.03, 18);
  b.wire(mat.dark, 0.018, [
    [-0.42, floor + 0.5, 0.12],
    [-0.36, floor + 0.9, 0.11],
    [-0.38, -0.2, 0.07],
    [-0.2, 0.045, 0.05],
    [-0.04, 0.03, 0.04],
  ]);
}

/** A horn at the end of a waveguide. */
function horn(k: Kind): void {
  const { kit, b, group, mat } = k;
  stand(k, -0.12, -0.38);
  b.box(mat.copper, [0.5, 0.2, 0.36], [-0.5, 0, 0], 0.01);
  b.box(mat.brass, [0.05, 0.34, 0.5], [-0.25, 0, 0], 0.008);
  b.box(mat.dark, [0.2, 0.26, 0.42], [-0.82, 0, 0], 0.02);
  const sheet = kit.own(
    new THREE.MeshStandardMaterial({
      color: kit.color('--place-coil'),
      roughness: 0.32,
      metalness: 0.85,
      side: THREE.DoubleSide,
    }),
  );
  // Four flat sheets from the waveguide to the mouth.
  const round = new THREE.CylinderGeometry(
    Math.SQRT1_2,
    0.2 * Math.SQRT1_2,
    0.7,
    4,
    1,
    true,
    Math.PI / 4,
  );
  const cone = round.toNonIndexed();
  round.dispose();
  cone.computeVertexNormals();
  const flare = kit.mesh(kit.geometry(cone), sheet, group);
  flare.rotation.z = -Math.PI / 2;
  flare.scale.set(0.95, 1, 1.25);
  flare.position.set(0.125, 0, 0);
  flare.castShadow = true;
}

/** A bulb in a metal reflector that opens along the beam. */
function lamp(k: Kind, token: string, strength: number): void {
  const { kit, b, group, mat } = k;
  stand(k, -0.3, -0.25);
  b.box(mat.dark, [0.12, 0.2, 0.2], [-0.25, -0.35, 0], 0.02);
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const r = 0.1 + (0.52 * i) / 14;
    profile.push(new THREE.Vector2(r, 1.75 * (r - 0.1) ** 2));
  }
  const inside = kit.own(
    new THREE.MeshStandardMaterial({
      color: kit.color('--place-steel'),
      roughness: 0.3,
      metalness: 0.75,
      side: THREE.DoubleSide,
    }),
  );
  const shade = kit.mesh(kit.geometry(new THREE.LatheGeometry(profile, 44)), inside, group);
  // The lathe's axis (+y) along the beam.
  shade.rotation.z = -Math.PI / 2;
  shade.position.x = -0.25;
  shade.castShadow = true;
  b.rod(mat.dark, 0.13, 0.32, [-0.4, 0, 0], [0, 0, Math.PI / 2], 0.13, 28);
  b.rod(mat.brass, 0.095, 0.12, [-0.2, 0, 0], [0, 0, Math.PI / 2], 0.095, 24);
  // Its light on the inside of the reflector, fading towards the rim.
  const lit = new THREE.LatheGeometry(profile, 44);
  const at = lit.getAttribute('position');
  const tint = new Float32Array(at.count * 4).fill(1);
  for (let i = 0; i < at.count; i++) {
    const out = (Math.hypot(at.getX(i), at.getZ(i)) - 0.1) / 0.52;
    tint[4 * i + 3] = 0.9 * (1 - out) ** 1.4;
  }
  lit.setAttribute('color', new THREE.BufferAttribute(tint, 4));
  const color = kit.color(token);
  const glow = kit.mesh(
    kit.geometry(lit),
    kit.own(
      new THREE.MeshBasicMaterial({
        color,
        vertexColors: true,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        forceSinglePass: true,
      }),
    ),
    group,
  );
  glow.name = 'em-glow';
  glow.rotation.z = -Math.PI / 2;
  glow.position.x = -0.24;
  // White-hot in the middle, the lamp's own colour towards its edge.
  const hot = new THREE.Color(color).lerp(new THREE.Color(kit.color('--place-paint-white')), 0.6);
  const bulb = kit.mesh(
    kit.sphere(),
    withRim(shining(kit, `#${hot.getHexString()}`, strength), {
      color,
      strength: 0,
      alpha: 0,
      ink: { color, amount: 1, power: 0.9 },
    }),
    group,
  );
  bulb.position.x = 0.02;
  bulb.scale.setScalar(0.17);
}

/** An upright discharge tube in its holder. */
function tube(k: Kind): void {
  const { kit, b, group, floor, mat } = k;
  b.rod(mat.dark, 0.4, 0.09, [-0.12, floor + 0.045, 0], [0, 0, 0], 0.36, 40);
  b.box(mat.shell, [0.1, 2.2, 0.42], [-0.24, floor + 1.18, 0], 0.03);
  for (const y of [-0.78, 0.78]) {
    b.box(mat.dark, [0.34, 0.14, 0.3], [-0.08, y, 0], 0.02);
    b.rod(mat.brass, 0.1, 0.09, [0, y - Math.sign(y) * 0.1, 0], [0, 0, 0], 0.1, 24);
  }
  const lit = kit.mesh(kit.cylinder(24), shining(kit, kit.color('--m3d-nucleolus')), group);
  lit.scale.set(0.075, 1.28, 0.075);
}

/** An evacuated tube: electrons from the hot cathode hit the slanted copper anode. */
function xrayTube(k: Kind): void {
  const { kit, b, group, floor, mat } = k;
  stand(k, -0.86, 0);
  b.rod(mat.dark, 0.2, 0.16, [0, -0.86, 0], [0, 0, 0], 0.2, 32);
  // The anode: its face looks half at the cathode, half along the beam.
  const anode = new THREE.CylinderGeometry(0.17, 0.17, 0.62, 32, 1);
  const p = anode.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, 0.31 - p.getX(i));
  anode.computeVertexNormals();
  b.add(mat.copper, anode, [0, -0.33, 0]);
  // The cathode: a cup with its filament, on two leads.
  b.rod(mat.metal, 0.13, 0.12, [0, 0.58, 0], [0, 0, 0], 0.15, 28);
  for (const z of [-0.05, 0.05]) b.bar(mat.metal, 0.014, [0, 0.62, z], [0, 0.98, z], 8);
  b.rod(mat.dark, 0.13, 0.14, [0, 0.98, 0], [0, 0, 0], 0.13, 28);
  b.wire(mat.red, 0.02, [
    [0, 1.04, 0],
    [-0.12, 1.16, 0.02],
    [-0.42, 0.9, 0.05],
    [-0.5, floor + 0.7, 0.05],
    [-0.42, floor + 0.05, 0.05],
  ]);
  const filament = kit.mesh(
    kit.cylinder(10),
    shining(kit, kit.color('--place-paint-yellow'), 1.2),
    group,
  );
  filament.scale.set(0.018, 0.17, 0.018);
  filament.rotation.x = Math.PI / 2;
  filament.position.y = 0.5;
  const glass = kit.mesh(
    kit.geometry(new THREE.CapsuleGeometry(0.4, 1.1, 8, 40)),
    kit.glass(kit.color('--text-muted'), {
      opacity: 0.2,
      roughness: 0.08,
      rim: { color: kit.color('--text-muted'), power: 2, alpha: 0.55 },
    }),
    group,
  );
  glass.position.y = 0.05;
  glass.renderOrder = 3;
}

/** The radiation sign, black on yellow, drawn by code. */
function sign(kit: SceneKit): THREE.Material {
  const ctx = canvasOf(256, 256);
  if (ctx) {
    ctx.fillStyle = kit.color('--place-paint-yellow');
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = kit.color('--place-ink');
    ctx.translate(128, 128);
    // Proportions of the sign: disc 1, blades from 1.5 to 5 (radii), 60° each, one downwards.
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, 2 * Math.PI);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + (i * 2 * Math.PI) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, 100, a - Math.PI / 6, a + Math.PI / 6);
      ctx.arc(0, 0, 30, a + Math.PI / 6, a - Math.PI / 6, true);
      ctx.fill();
    }
  }
  const map = printed(kit, ctx);
  return kit.own(
    new THREE.MeshStandardMaterial({
      color: map ? NEUTRAL : kit.color('--place-paint-yellow'),
      map,
      roughness: 0.5,
    }),
  );
}

/** A radioactive pellet in a lead block with a bore along the beam. */
function lead(k: Kind): void {
  const { kit, b, group, floor, mat } = k;
  const grey = new THREE.Color(kit.color('--place-steel'));
  grey.lerp(new THREE.Color(kit.color('--place-ink')), 0.62);
  const block = kit.solid(`#${grey.getHexString()}`, { roughness: 0.55, metalness: 0.5 });
  const [w, h] = [0.95, 1.05];
  const low = -h / 2;
  b.add(block, bevelledBox([w, h, h], 0.05), [-0.15, 0, 0]);
  for (const z of [-0.36, 0.36])
    b.box(mat.dark, [0.8, low - floor, 0.12], [-0.15, (low + floor) / 2, z], 0.02);
  const face = -0.15 + w / 2;
  b.add(mat.metal, new THREE.TorusGeometry(0.15, 0.03, 12, 36), [face, 0, 0], [0, Math.PI / 2, 0]);
  b.rod(mat.dark, 0.145, 0.004, [face + 0.002, 0, 0], [0, 0, Math.PI / 2], 0.145, 32);
  b.add(mat.brass, new THREE.SphereGeometry(0.06, 18, 14), [face + 0.01, 0, 0]);
  const plate = kit.mesh(kit.geometry(new THREE.PlaneGeometry(0.56, 0.56)), sign(kit), group);
  plate.position.set(-0.15, 0, h / 2 + 0.004);
}

const BUILD: Record<BandId, (k: Kind) => void> = {
  radio: aerial,
  microwave: horn,
  ir: (k) => {
    lamp(k, '--place-paint', 1);
  },
  visible: (k) => {
    lamp(k, '--place-paint-yellow', 1.1);
  },
  uv: tube,
  xray: xrayTube,
  gamma: lead,
};

/** The source of a band with the middle of its beam at `at`; what it stands on at height `floor`. */
export function addSource(kit: SceneKit, band: BandId, at: Vec3, floor: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'em-source';
  group.position.set(...at);
  kit.scene.add(group);
  const b = new Built(kit, group);
  BUILD[band]({ kit, b, group, floor: floor - at[1], mat: materials(kit) });
  b.done();
  return group;
}
