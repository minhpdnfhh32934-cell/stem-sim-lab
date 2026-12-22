import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../content';
import type { RawContent } from '../../game/content';
import { benchFixture } from '../../game/benchFixture';
import { ItemDefinitionSchema } from '../../gameplay/item';
import { RoomDefinitionSchema } from '../../world/definitions';
import { WALL_THICKNESS } from '../../world/roomGeometry';
import { entityFromPlacement, type WorldEntity } from '../../world/World';
import { PHASE_N7_BASES, PHASE_N7B_BASES } from '../../persistence/phaseN7';
import { benchModel } from './bench/registry';
import { buildSpringFrame } from './hookeModel';
import { buildLauncher } from './launcherModel';
import { buildPendulumFrame } from './pendulumModel';
import { buildTowerFrame } from './towerModel';

// Characterization: every apparatus placed in shipped content, drawn by its builder where
// WorldRenderer.addEntity puts it, stays in its room. The collider is only the item's box, and the
// drawn apparatus reaches well past it (a pendulum frame holds its pivot 3.6 m up over a 0.08 m
// box). A part may sink into the shell the renderer draws, half a wall thick (buildRooms), and no
// deeper. Only the frames are drawn here, not what ExperimentView adds (bob, carriage, hanger),
// except a bench's rig, at full scale; a bench by its registered model (bench/registry.test.ts:
// every one has one). The wing's benches ship; the fixture's board is also checked on its own.

const PANEL_EMBED = WALL_THICKNESS / 2;
const DEG = Math.PI / 180;
// The launcher's barrel is drawn at the launch angle: 0–90° in 5° steps (experiments/projectile-motion.json).
const LAUNCH_ANGLES = Array.from({ length: 19 }, (_, i) => i * 5);

/** Every apparatus placed in this content, with its room's bounds. */
function apparatusOf(content: RawContent) {
  const items = new Map(
    (content.items as unknown[]).map((raw) => {
      const item = ItemDefinitionSchema.parse(raw);
      return [item.id, item] as const;
    }),
  );
  return (content.rooms as unknown[]).flatMap((raw) => {
    const room = RoomDefinitionSchema.parse(raw);
    return room.placements.flatMap((placement) => {
      const item = items.get(placement.item)!;
      const { launcher, pendulum, dropTower, springStand, bench } = item;
      if (!launcher && !pendulum && !dropTower && !springStand && !bench) return [];
      const placed = entityFromPlacement(room.id, placement, item);
      // Phase N7a: a base kept in a store (N7a or N7b) is drawn there as its stowed box, its rig nowhere; it is
      // measured where it stood on the O-bench (its old pose, as a v16 migration keeps it).
      const stood = PHASE_N7_BASES[placed.id] ?? PHASE_N7B_BASES[placed.id];
      if (typeof placement.params.shelf === 'string' && !stood) return [];
      const entity: WorldEntity = stood
        ? { ...placed, pose: { position: [...stood.position], rotation: [...stood.rotation] } }
        : placed;
      return [{ id: entity.id, bounds: room.bounds, entity }];
    });
  });
}

/** The world box of the apparatus as addEntity draws it, at every launch angle; then freed. */
function drawnBox({ item, pose }: WorldEntity): THREE.Box3 {
  const painted = new THREE.MeshStandardMaterial();
  const launcher = item.launcher ? buildLauncher(item, item.launcher, painted) : null;
  const frame =
    launcher ??
    (item.pendulum
      ? buildPendulumFrame(item, item.pendulum, painted)
      : item.springStand
        ? buildSpringFrame(item, item.springStand, painted)
        : item.bench
          ? benchModel(item.bench.model)!.frame(item, painted)
          : buildTowerFrame(item, item.dropTower!, painted));
  const group = new THREE.Group();
  group.position.fromArray(pose.position);
  group.quaternion.fromArray(pose.rotation);
  group.add(new THREE.Mesh(frame.body, painted), frame.parts);
  const bench = item.bench && benchModel(item.bench.model)!;
  const rig = bench ? (bench.rig?.(item) ?? null) : null;
  // Each variable the rig reads at its model's declared `fullScale`, else 1 (the demo board's 0–1
  // level). Full scale only where declared: a rig whose part can pass its frame declares it.
  const sample = Object.fromEntries(
    (bench ? (bench.reads ?? []) : []).map((v) => [v, bench?.fullScale?.[v] ?? 1]),
  );
  rig?.pose({ status: 'running', parameters: {}, sample }, 1 / 60);
  if (rig) group.add(rig.group);
  if (launcher) group.add(launcher.pivot);
  const box = new THREE.Box3();
  for (const deg of launcher ? LAUNCH_ANGLES : [0]) {
    if (launcher) launcher.pivot.rotation.z = deg * DEG;
    group.updateMatrixWorld(true);
    box.union(new THREE.Box3().setFromObject(group));
  }
  frame.dispose();
  rig?.dispose();
  painted.dispose();
  return box;
}

/** Each apparatus's smallest margin to its room's faces; each checked against PANEL_EMBED. */
function smallestMargins(content: RawContent): Record<string, string> {
  const smallest: Record<string, string> = {};
  for (const { id, bounds, entity } of apparatusOf(content)) {
    const box = drawnBox(entity);
    const { min, max } = bounds;
    const margins = {
      west: box.min.x - min[0],
      east: max[0] - box.max.x,
      floor: box.min.y - min[1],
      ceiling: max[1] - box.max.y,
      north: box.min.z - min[2],
      south: max[2] - box.max.z,
    };
    const [face, margin] = Object.entries(margins).reduce((a, b) => (b[1] < a[1] ? b : a));
    expect(margin, id).toBeGreaterThanOrEqual(-PANEL_EMBED);
    // To the mm, as content is authored (the geometry is float32); rounded first, so a margin a
    // hair below 0 reads 0.000, not -0.000.
    smallest[id] = `${(Math.round(margin * 1000) / 1000).toFixed(3)} m (${face})`;
  }
  return smallest;
}

describe('drawn apparatus extents (characterization)', () => {
  it('keeps every apparatus in shipped content inside its room, sunk no deeper than PANEL_EMBED', () => {
    // Measured at a1ca48c (the wing at Phase T-1a); the Physics wing re-measured at Phase N1 (one
    // hall, the tall-rig corner, the dark booth) and at Phase N11 (its topic rooms): the smallest
    // margin of each, to its room's faces.
    expect(smallestMargins(bundledContent)).toEqual({
      // Phase N11: the Physics wing by topic room — each apparatus at work on its own bench against
      // a wall (its margin to that wall: the bench's depth less its work position's offset) or on
      // its floor bay; the launcher on its pad, the tower on the floor, the air track's hanging
      // mass at its fall's end just above the floor. The parked experiments: parkedPhysics.ts.
      'phys-kinematics/launcher': '0.000 m (floor)',
      'phys-kinematics/speed': '0.517 m (west)',
      'phys-kinematics/tower': '0.000 m (floor)',
      'phys-kinematics/newton': '0.016 m (floor)',
      'phys-electricity/circuit': '0.367 m (east)',
      'phys-electricity/emf': '0.367 m (east)',
      'phys-electricity/power': '0.367 m (south)',
      'phys-electricity/rc': '0.367 m (west)',
      'phys-field-booth/field': '0.150 m (south)',
      // Phase 2a (2026-12-14): Dynamics — five on their benches against its walls, Hooke's spring
      // stand on its floor bay.
      'phys-dynamics/atwood': '0.517 m (north)',
      'phys-dynamics/forces': '0.607 m (east)',
      'phys-dynamics/incline': '0.487 m (west)',
      'phys-dynamics/lever': '0.577 m (east)',
      'phys-dynamics/spring': '0.000 m (floor)',
      'phys-dynamics/whirl': '0.220 m (east)',
      // Phase 2b (2026-12-15): Energy & Momentum — both tracks on their benches against its north wall.
      'phys-energy/collision': '0.567 m (north)',
      'phys-energy/energy': '0.582 m (north)',
      // Phase 2b (2026-12-15): Optics — four stations on matte-black optics benches.
      'phys-optics/lens': '0.322 m (south)',
      'phys-optics/mirror': '0.210 m (north)',
      'phys-optics/refraction': '0.210 m (north)',
      'phys-optics/young': '0.250 m (south)',
      // Phase 2b (2026-12-15): Fluids, Heat & Gases — six on their wide benches against its walls.
      'phys-matter/boyle': '0.517 m (east)',
      'phys-matter/buoyancy': '0.607 m (west)',
      'phys-matter/calorimeter': '0.517 m (north)',
      'phys-matter/charles': '0.517 m (east)',
      'phys-matter/ice': '0.517 m (north)',
      'phys-matter/pressure': '0.517 m (west)',
      // Phase 3 (2026-12-15): Waves — four on their wide benches against its walls, the pendulum's
      // gantry on its floor bay, the ripple tank on its bench in the darkroom.
      'phys-waves/pendulum': '0.000 m (floor)',
      'phys-waves/resonance': '0.567 m (north)',
      'phys-waves/sound': '0.517 m (south)',
      'phys-waves/string': '0.567 m (south)',
      'phys-waves/tube': '0.517 m (south)',
      'phys-ripple-booth/ripple': '0.125 m (south)',
      // Phase 2b (2026-12-15): Magnetism & Nuclear — two on the east wall's benches, two on the
      // south wall's.
      'phys-magnetism/balance': '0.517 m (east)',
      'phys-magnetism/decay': '0.517 m (south)',
      'phys-magnetism/generator': '0.507 m (south)',
      'phys-magnetism/induction': '0.517 m (east)',
      // The Chemistry Lab's: titration on the west island, heating on its bench, the colorimeter
      // on the north wall's bench, the dilution bench (physical lab) on its bench.
      'chemistry-lab/titration': '0.900 m (floor)',
      'chemistry-lab/dilution': '0.900 m (floor)',
      'chemistry-lab/kinetics': '0.330 m (north)',
      'chemistry-lab/heating': '0.900 m (floor)',
      'chemistry-lab/solubility': '0.900 m (floor)', // T-5: on its island
      // Phase X: the practice room's stations; Phase N1: in the hall — on the O-bench (floor), the
      // halogens on the north wall's bench, the simulation tables along the south wall.
      'chemistry-lab/ph': '0.900 m (floor)',
      'chemistry-lab/ions': '0.900 m (floor)',
      'chemistry-lab/separation': '0.900 m (floor)',
      'chemistry-lab/neutralisation': '0.900 m (floor)',
      'chemistry-lab/equilibrium': '0.900 m (floor)',
      'chemistry-lab/galvanic': '0.900 m (floor)',
      'chemistry-lab/electrolysis': '0.900 m (floor)',
      'chemistry-lab/halogens': '0.250 m (north)',
      'chemistry-lab/corrosion': '0.899 m (floor)',
      'chemistry-lab/soap': '0.900 m (floor)',
      'chemistry-lab/gas-speeds': '0.175 m (south)',
      'chemistry-lab/collisions-table': '0.175 m (south)',
      'chemistry-lab/atom-table': '0.250 m (south)',
      'chemistry-lab/orbital-table': '0.230 m (south)',
      'chemistry-lab/shapes-table': '0.240 m (south)',
      'chemistry-lab/balance-table': '0.240 m (south)',
      // Phase N1 (Biology): the practice room's stations on the hall's O-bench, the seedlings in
      // the greenhouse against its north wall.
      'biology-lab/division-table': '0.894 m (floor)',
      'biology-lab/gene-table': '0.900 m (floor)',
      'biology-lab/drift-table': '0.900 m (floor)',
      'biology-lab/growth-table': '0.900 m (floor)',
      'biology-lab/meadow-table': '0.900 m (floor)',
      'biology-lab/agar-table': '0.900 m (floor)',
      'biology-lab/cell-table': '0.900 m (floor)',
      'biology-lab/yeast-table': '0.900 m (floor)',
      'biology-lab/heart-table': '0.900 m (floor)',
      'biology-annex/seedling-table': '0.340 m (north)',
      'biology-lab/dna-table': '0.900 m (floor)',
      'biology-lab/karyotype-table': '0.900 m (floor)',
      // The Biology Lab's: osmosis on the west wall's bench, enzyme on the north wall's bench,
      // photosynthesis on the lab bench, the microscope on its desk by the south wall.
      'biology-lab/osmosis': '0.255 m (west)',
      'biology-lab/enzyme': '0.370 m (north)',
      'biology-lab/photosynthesis': '0.900 m (floor)',
      'biology-lab/digital-microscope': '0.232 m (south)',
      'biology-lab/transpiration': '0.900 m (floor)', // T-6: the potometer on its island
      'biology-lab/respiration': '0.900 m (floor)', // T-6b: the respirometer
      'biology-lab/pea-cross': '0.900 m (floor)', // T-6b: the seed tray
      'biology-lab/mark-recapture': '0.900 m (floor)', // T-6b: the bean jar
      'biology-lab/food-tests': '0.900 m (floor)', // T-6b: the food-test rack
    });
  });

  it('keeps the fixture bench, its rig at full scale, inside the Physics Lab', () => {
    expect(smallestMargins(benchFixture())['physics-lab/demo-board-station']).toBe(
      '0.900 m (floor)',
    );
  });
});
