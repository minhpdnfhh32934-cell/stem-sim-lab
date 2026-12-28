import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { continueInto, sceneSave } from './saves';
import {
  A_DOOR,
  ATWOOD,
  CALORIMETER,
  D_DOOR,
  DECAY,
  E_DOOR,
  ENERGY_TRACK,
  FIELD,
  G_DOOR,
  LAUNCHER,
  M_DOOR,
  O_DOOR,
  OHM,
  OPTICS,
  RIPPLE,
  roomMiddle,
  SOUND,
  TOWER,
  W_DOOR,
  WING_SCENE,
} from './station';
import { afterFrame, EYE_HEIGHT, type Vec3 } from './support';
import { countWebGL, webglCounts, type WebGLCounts } from './webgl';

// Draw calls and live WebGL objects at named views, in the real app: Continue (no developer jump)
// from a save standing at the view, under a graphics quality written before load where Settings
// keeps it. 10 frames after the scene shows, it reads the page canvas's live GL objects by kind
// and one frame's draw calls, shadow pass included (webgl.ts); 10 frames later it reads again, and
// the two must be equal. No absolute number is asserted but one ceiling (CEILING, Dynamics' draws):
// the first reading is the view's baseline,
// an annotation and a stdout line with the project and the WebGL renderer (SwiftShader here:
// counts only, never timings or GPU numbers). The first reading is taken once the counts hold
// for 10 frames (background compiles done). One test per view and quality, each with a fresh
// page and storage: nothing is shared or cleaned up.

interface View {
  scene: string;
  name: string;
  stand: Vec3;
  look: Vec3;
}

const content = (file: string) =>
  JSON.parse(readFileSync(new URL(`../src/content/${file}`, import.meta.url), 'utf8')) as unknown;
const scenes = content('scenes.json') as {
  id: string;
  kind: string;
  spawn?: { position: Vec3; yaw?: number }; // every world scene has one, yaw 0 by default
}[];

/** Each world scene at its spawn, looking along the spawn yaw at eye level (yaw 0 faces −Z). */
const SPAWNS = scenes.flatMap(({ id, kind, spawn }): View[] => {
  if (kind !== 'world' || !spawn) return [];
  const [x, y, z] = spawn.position;
  const yaw = spawn.yaw ?? 0;
  const look: Vec3 = [x - Math.sin(yaw), y + EYE_HEIGHT, z - Math.cos(yaw)];
  return [{ scene: id, name: 'spawn', stand: spawn.position, look }];
});
const LAB = WING_SCENE;
/** The Physics wing's rooms (Phase N11), each from where it is worked or entered (e2e/station.ts). */
const at = (p: { x: number; z: number }): Vec3 => [p.x, 0, p.z];
/** Kinematics down the launch lane from beside the launcher. */
const K_LANE: View = {
  scene: LAB,
  name: 'k-lane',
  stand: at(LAUNCHER.stand),
  look: LAUNCHER.at(20, 1.6, 0),
};
/** Kinematics' station wall, from the middle of the room before the drop tower. */
const K_STATIONS: View = {
  scene: LAB,
  name: 'k-stations',
  stand: at(TOWER.floor(0, 4)),
  look: TOWER.at(0, 1.5, 0),
};
/** Electricity from just inside its door, across to the circuit benches' wall. */
const E_CENTRE: View = {
  scene: LAB,
  name: 'e-centre',
  stand: at(E_DOOR.inside),
  look: OHM.at(0, 1.2, 0),
};
/** The field booth (dark), before its display. */
const BOOTH: View = {
  scene: LAB,
  name: 'booth',
  stand: at(FIELD.stand),
  look: FIELD.at(0, 1.2, 0),
};

/** Dynamics (N11 phase 2a) from just inside its door, across to the Atwood machine's bench. */
const D_CENTRE: View = {
  scene: LAB,
  name: 'd-centre',
  stand: at(D_DOOR.inside),
  look: ATWOOD.at(0, 1.2, 0),
};
/**
 * Energy & Momentum (N11 phase 2b) from just inside its door, across to its north wall: between the
 * energy track's bench and the air track's (1.75 m along from the energy track), both shelves in view.
 */
const A_CENTRE: View = {
  scene: LAB,
  name: 'a-centre',
  stand: at(A_DOOR.inside),
  look: ENERGY_TRACK.at(1.75, 1.2, 0),
};
/** Optics (N11 phase 2b) from just inside its door, across the darkroom towards the east wall. */
const O_CENTRE: View = {
  scene: LAB,
  name: 'o-centre',
  stand: at(O_DOOR.inside),
  look: roomMiddle(OPTICS),
};

/** Fluids, Heat & Gases (N11 phase 2b) from just inside its door, across to the north benches. */
const M_CENTRE: View = {
  scene: LAB,
  name: 'm-centre',
  stand: at(M_DOOR.inside),
  look: CALORIMETER.at(0, 1.2, 0),
};

/**
 * Oscillations & Waves (N11 phase 3, 2026-12-15) from just inside its door, across to the south
 * wall's benches (the sound frequency's in the middle), the pendulum's gantry to the left.
 */
const W_CENTRE: View = {
  scene: LAB,
  name: 'w-centre',
  stand: at(W_DOOR.inside),
  look: SOUND.at(0, 1.2, 0),
};
/** Its ripple darkroom (dark), before the ripple tank. */
const RIPPLE_ROOM: View = {
  scene: LAB,
  name: 'ripple',
  stand: at(RIPPLE.stand),
  look: RIPPLE.at(0, 1.2, 0),
};

/**
 * Magnetism & Nuclear (N11 phase 2b, 2026-12-15) from just inside its door, across to the decay
 * counter's bench in its south-east corner (the induction track's bench on the east wall beside it).
 */
const G_CENTRE: View = {
  scene: LAB,
  name: 'g-centre',
  stand: at(G_DOOR.inside),
  look: DECAY.at(0, 1.2, 0),
};

/** The views measured under each graphics quality, keyed by the value Settings stores. */
// Medium is the former High (2026-11-18): its views and the former Medium's.
const VIEWS = {
  medium: [
    ...[...SPAWNS, K_LANE, K_STATIONS, E_CENTRE, BOOTH, D_CENTRE],
    ...[A_CENTRE, O_CENTRE, M_CENTRE, W_CENTRE, RIPPLE_ROOM, G_CENTRE],
  ],
  low: [K_STATIONS, E_CENTRE, K_LANE],
};

/**
 * The most draws a view may take, where one is asserted (N11 wing entry, 2026-12-14): Dynamics from
 * its door drew 425 at Medium with every decor part instanced, 213 with its small items batched
 * (decorBatches.ts `small`; RTX 5070 laptop, D3D11). A little over that, so only losing the batches
 * (or a new item drawn apart per part) fails here. Waves from its door (N11 phase 3) is held to the
 * same ceiling: not yet measured when it was added (no browser on the building machine).
 */
const CEILING: Record<string, number> = {
  'physics-lab/d-centre medium': 250,
  // Energy & Momentum (N11 phase 2b, 2026-12-15): held to the same ceiling; not yet measured.
  'physics-lab/a-centre medium': 250,
  'physics-lab/o-centre medium': 250,
  'physics-lab/m-centre medium': 250,
  'physics-lab/w-centre medium': 250,
  // Magnetism & Nuclear from its door (N11 phase 2b): four stations, not yet measured; Dynamics'
  // ceiling (six stations) holds it to the same small-decor batches. (G: m-centre is Matter's.)
  'physics-lab/g-centre medium': 250,
};

/** At least 10 display frames (afterFrame waits two). */
async function tenFrames(page: Page) {
  for (let i = 0; i < 5; i++) await afterFrame(page);
}

const counts = ({ live, draws, elsewhere }: WebGLCounts) => ({ draws, ...live, elsewhere });

for (const [quality, views] of Object.entries(VIEWS)) {
  for (const view of views) {
    const label = `${view.scene}/${view.name} ${quality}`;
    test(`draw calls: ${label}`, async ({ page }) => {
      test.setTimeout(180_000);
      // The hub's emblem lights up every 12 s and is one draw while it does: here it stands still.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.addInitScript(countWebGL);
      await page.addInitScript(
        (value) => localStorage.setItem('simlab.settings.graphics', value),
        quality,
      );
      const errors = await continueInto(page, sceneSave(view.scene, view.stand, view.look));
      // The game read the quality: a stored value it rejects falls back to medium.
      await expect(page.locator('.debug-text')).toContainText(`graphics ${quality})`);
      await tenFrames(page);
      // The load's hidden parts compile in the background, left alone while the GPU process links
      // them (compileOnly): their shaders are freed a second or two after the scene shows. The
      // baseline is the first reading that holds for 10 frames; one that keeps changing (a leak)
      // never does and times out.
      let first = await webglCounts(page);
      await expect
        .poll(
          async () => {
            await tenFrames(page);
            const now = await webglCounts(page);
            const same = JSON.stringify(counts(now)) === JSON.stringify(counts(first));
            first = now;
            return same;
          },
          // The hub takes about a second a frame in software: 10 frames, three times over.
          { timeout: 60_000 },
        )
        .toBe(true);
      const values = Object.entries(counts(first)).map(([name, n]) => `${name}=${n}`);
      const line = `[${test.info().project.name}] ${first.renderer} | ${label} ${values.join(' ')}`;
      test.info().annotations.push({ type: 'draw-calls', description: line });
      process.stdout.write(`${line}\n`);
      const ceiling = CEILING[label];
      if (ceiling !== undefined)
        expect(first.draws, `${label}: draws`).toBeLessThanOrEqual(ceiling);
      await tenFrames(page);
      const again = await webglCounts(page);
      expect(counts(again), `${label}: still changing 10 frames later`).toEqual(counts(first));
      expect(errors).toEqual([]);
    });
  }
}
