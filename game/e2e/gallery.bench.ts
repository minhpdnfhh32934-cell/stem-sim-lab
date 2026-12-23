import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { sceneSave } from './saves';
import {
  BOOTH,
  centreOf,
  E_DOOR,
  ELECTRICITY,
  FIELD,
  type Floor,
  frameOf,
  GALLERY,
  HUB_DOOR,
  KINEMATICS,
  LAUNCHER,
  OHM,
  TOWER,
  WING_SCENE,
  WING_STATIONS,
} from './station';
import { menuContinue, type Vec3 } from './support';

// A picture of every experiment's apparatus and the five Physics wing overview views on the real
// GPU (GALLERY=1 npm run bench -- --project=gpu -g gallery): a clarity review of the stations and
// rooms, not a test. Retargeted to the Physics wing (Phase N11, 2026-12-14).

const SCENE_OF: Record<string, string> = {
  [GALLERY]: WING_SCENE,
  [KINEMATICS]: WING_SCENE,
  [ELECTRICITY]: WING_SCENE,
  [BOOTH]: WING_SCENE,
  'chemistry-lab': 'chemistry-lab',
  'biology-annex': 'biology-lab',
  'biology-lab': 'biology-lab',
};

const floor3 = (p: Floor): Vec3 => [p.x, 0, p.z];
const HUB = frameOf(HUB_DOOR.id);
const WING_STATION_BY_ID = new Map(WING_STATIONS.map((s) => [s.id, s]));

interface Shot {
  readonly name: string;
  readonly scene: string;
  readonly stand: Vec3;
  readonly look: Vec3;
  readonly station?: boolean;
}

const WING_OVERVIEW_SHOTS: readonly Shot[] = [
  {
    name: 'wing-gallery',
    scene: WING_SCENE,
    stand: floor3(HUB.floor(0, 1.0)),
    look: HUB.at(0, 1.6, 8),
  },
  {
    name: 'wing-k-lane',
    scene: WING_SCENE,
    stand: floor3(LAUNCHER.stand),
    look: LAUNCHER.at(20, 1.6, 0),
  },
  {
    name: 'wing-k-stations',
    scene: WING_SCENE,
    stand: floor3(TOWER.floor(0, 4)),
    look: TOWER.at(0, 1.5, 0),
  },
  {
    name: 'wing-e-centre',
    scene: WING_SCENE,
    stand: floor3(E_DOOR.inside),
    look: OHM.at(0, 1.2, 0),
  },
  {
    name: 'wing-booth',
    scene: WING_SCENE,
    stand: floor3(FIELD.stand),
    look: FIELD.at(0, 1.2, 0),
  },
];

interface Placement {
  id: string;
  position: number[];
  rotationY?: number;
  params?: { experimentId?: string };
}

const placements: unknown = JSON.parse(readFileSync('src/content/lab-placements.json', 'utf8'));
const far = Number(process.env.GALLERY_M ?? 2.2);
const STATION_SHOTS: readonly Shot[] = (
  placements as { room: string; placements: Placement[] }[]
).flatMap((g) =>
  g.placements
    .filter((p) => p.params?.experimentId)
    .map((p): Shot => {
      const scene = SCENE_OF[g.room];
      if (!scene) throw new Error(`no scene for ${g.room}`);
      const experiment = p.params?.experimentId ?? '';
      const wing = WING_STATION_BY_ID.get(`${g.room}/${p.id}`);
      if (wing) {
        return {
          name: experiment,
          scene,
          stand: floor3(wing.stand),
          look: centreOf(wing.id),
          station: true,
        };
      }
      const turn = p.rotationY ?? 0;
      const [x, , z] = p.position as [number, number, number];
      return {
        name: experiment,
        scene,
        stand: [x + Math.sin(turn) * far, 0, z + Math.cos(turn) * far],
        look: [x, 1.15, z],
        station: true,
      };
    }),
);

const SHOTS: readonly Shot[] = [...WING_OVERVIEW_SHOTS, ...STATION_SHOTS];

test.skip(!process.env.GALLERY, 'GALLERY=1 to take the pictures');

const only = process.env.GALLERY_ONLY ? new RegExp(process.env.GALLERY_ONLY) : null;
for (const s of SHOTS.filter((x) => !only || only.test(x.name))) {
  test(`gallery ${s.name}`, async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('simlab.settings.graphics', 'medium');
    });
    await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
      key: 'simlab.save.slot-1',
      value: JSON.stringify(sceneSave(s.scene, s.stand, s.look)),
    });
    await page.goto('/');
    await menuContinue(page);
    await expect(page.locator('.hud-hotbar, .hotbar').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(5000); // the lab pack in, shaders compiled, screens painted
    // GALLERY_EXPLAIN=1: the Explain view opened (H) on station shots, the camera's glide done.
    if (process.env.GALLERY_EXPLAIN && s.station) {
      await page.keyboard.press('h');
      await expect(page.locator('.explain-panel')).toBeVisible();
      await page.waitForTimeout(1500);
    }
    await page.screenshot({ path: test.info().outputPath(`${s.name}.png`) });
  });
}
