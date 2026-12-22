import { expect, test } from '@playwright/test';
import { continueInto, sceneSave } from './saves';
import { Aim, approach, dial, expectDebug, openResults, shot, use, type Vec3 } from './support';

// The later physics benches (Phase T-2 adds measuring speed), each moved whole by Phase N1 into the
// Physics hall (the O-bench ring, its stations facing out), the tall-rig corner or the dark optics
// booth, in the real app, one test each: found in the catalog, reached by Continue from a save of a
// player standing in front of the station's board (no developer jump), played with keyboard and
// mouse: read the board, walk to the desk, set the dials the checklist asks for, RUN, the results
// on the monitor beside their theory, the run marked in the catalog. The monitors stand over their
// bench, opened from the desk's stand. (Buoyancy and resonance are by hand since Phase N3:
// buoyancy.spec, resonance.spec; every other Physics experiment since Phase N3–N5, each in its own
// spec — see the list below. Only the Biology wing's desks are left here.)

interface Bench {
  experiment: string;
  /** Its scene (the Physics Lab by default), the room it stands in, where the catalog says it is played. */
  scene?: string;
  room: string;
  place: string;
  /** Part of its name, in the results panel's title. */
  name: string;
  station: string;
  board: string;
  /** The board's face, 1.375 m up and 0.02 m off its wall. */
  boardFace: Vec3;
  /** Where the save stands the player, looking at the board. */
  atBoard: [number, number];
  /** The way from the board to the desk; its last point is where the player stands at the desk. */
  toDesk: [number, number][];
  /** Dials turned at the desk: target, placement suffix, key, presses. */
  dials: [Vec3, string, 'e' | 'g', number][];
  run: Vec3;
  apparatus: Vec3;
  /** The way from the desk to where the monitor is in reach (none: from the desk). */
  toMonitor: [number, number][];
  monitor: Vec3;
  /** The checklist's next step after the dials (k), after the run (k + 1), after the monitor. */
  steps: [number, number, number];
  /** Results whose simulated value must read as its theory. */
  compare: string[];
}

const BENCHES: Bench[] = [
  // The Physics hall's desks are all gone; each experiment is worked by hand in its own spec:
  // Phase N3 — measuring-speed, buoyancy, mechanical-energy (energy-track), collisions, atwood,
  // force-composition (force-board), moment-of-force (lever), circular-motion (whirl); Phase N2 —
  // newtons-second-law (newton); Phase N4 — electrical-power, cell-emf, capacitor, magnetic-force,
  // induction, ac-generator; Phase N5 — specific-heat, latent-heat, boyle, charles, liquid-pressure,
  // refraction, optics-booth (reflection, converging-lens, double-slit, ripple-tank), standing-wave,
  // speed-of-sound, sound-frequency, electric-field, radioactive-decay. Since Phase N11 the open
  // ones are in the Physics wing (Kinematics: measuring-speed, newton, free-fall, the projectile
  // specs; Electricity: ohms-law, electrical-power, cell-emf, capacitor, electric-field; Dynamics,
  // N11 phase 2a: atwood, hooke, inclined-plane, whirl, force-board, lever; N11 phase 2b: Energy &
  // Momentum's energy-track and collisions, Optics' refraction, reflection, converging-lens,
  // double-slit, Fluids, Heat & Gases' buoyancy, liquid-pressure, specific-heat, latent-heat, boyle,
  // charles, Magnetism & Nuclear's magnetic-force, induction, ac-generator, radioactive-decay;
  // phase 3: Waves' pendulum, resonance, sound-frequency, standing-wave, speed-of-sound): since
  // 2026-12-15 none is tagged @planned any more.
  {
    experiment: 'transpiration',
    scene: 'biology-lab',
    room: 'biology-lab',
    place: 'Played in Biology Laboratory',
    name: 'Transpiration',
    station: 'transpiration',
    board: 'Transpiration — instructions',
    boardFace: [-14.62, 2.425, -0.25],
    atBoard: [-16.1, -0.25],
    toDesk: [
      [-16.1, 0.6],
      [-16.1, 0.6],
    ],
    dials: [
      [[-15.55, 0.875, -0.2], 'transpiration-dial-light', 'e', 1], // I 10 000 → 20 000 lux
      [[-15.55, 0.875, 0], 'transpiration-dial-humidity', 'g', 1], // RH 50 → 30 %
    ],
    run: [-15.55, 0.875, 0.65],
    apparatus: [-14.6, 1.3, 0.6],
    toMonitor: [],
    // 5 cm above the potometer's top (1.65 m): at its height the view grazed it (GPU ni-b12).
    monitor: [-14.305, 1.7, 0.55],
    steps: [3, 4, 5],
    compare: ['distance', 'uptake', 'transpirationRate'],
  },
  {
    experiment: 'solubility',
    scene: 'chemistry-lab',
    room: 'chemistry-lab',
    place: 'Played in Chemistry Laboratory',
    name: 'Solubility',
    station: 'solubility',
    board: 'Solubility — instructions',
    boardFace: [6.65, 2.425, -9.62],
    atBoard: [6.65, -11.1],
    toDesk: [
      [5.8, -11.1],
      [5.8, -11.1],
    ],
    dials: [
      [[6.6, 0.875, -10.55], 'solubility-dial-solid', 'e', 1], // KNO₃ → NaCl
      [[6.4, 0.875, -10.55], 'solubility-dial-temperature', 'e', 1], // 20 → 40 °C
    ],
    run: [5.75, 0.875, -10.55],
    apparatus: [5.8, 1.2, -9.6],
    toMonitor: [],
    monitor: [5.85, 1.65, -9.305],
    steps: [3, 4, 5],
    compare: ['residue', 'dissolved', 'concentration'],
  },
  {
    experiment: 'seed-respiration',
    scene: 'biology-lab',
    room: 'biology-lab',
    place: 'Played in Biology Laboratory',
    name: 'Respiration of germinating seeds',
    station: 'respiration',
    board: 'Respiration — instructions',
    boardFace: [-14.62, 2.425, 3.55],
    atBoard: [-16.1, 3.55],
    toDesk: [
      [-16.1, 4.4],
      [-16.1, 4.4],
    ],
    dials: [
      [[-15.55, 0.875, 3.6], 'respiration-dial-seeds', 'e', 1], // peas → sunflower seeds
      [[-15.55, 0.875, 3.8], 'respiration-dial-temperature', 'e', 1], // T 20 → 25 °C
    ],
    run: [-15.55, 0.875, 4.45],
    apparatus: [-14.6, 1.3, 4.4],
    toMonitor: [],
    // 5 cm above the respirometer's top (1.65 m): at its height the view grazed it (GPU ni-b12).
    monitor: [-14.305, 1.7, 4.35],
    steps: [3, 4, 5],
    compare: ['gasTakenUp', 'uptakeRate'],
  },
  {
    experiment: 'mendelian-cross',
    scene: 'biology-lab',
    room: 'biology-lab',
    place: 'Played in Biology Laboratory',
    name: 'Mendel',
    station: 'pea-cross',
    board: 'Pea cross — instructions',
    boardFace: [-5.15, 2.425, -1.12],
    atBoard: [-5.15, -2.6],
    toDesk: [
      [-6, -2.6],
      [-6, -2.6],
    ],
    dials: [
      [[-5.2, 0.875, -2.05], 'pea-cross-dial-parent1', 'g', 1], // P₁ YyRr → Yyrr
      [[-5.4, 0.875, -2.05], 'pea-cross-dial-parent2', 'g', 1], // P₂ YyRr → Yyrr
    ],
    run: [-6.05, 0.875, -2.05],
    apparatus: [-6, 1.3, -1.1],
    toMonitor: [],
    monitor: [-5.95, 1.65, -0.805],
    steps: [3, 4, 5],
    compare: ['degreesOfFreedom', 'smallestExpected'],
  },
  {
    experiment: 'mark-recapture',
    scene: 'biology-lab',
    room: 'biology-lab',
    place: 'Played in Biology Laboratory',
    name: 'Estimating a population',
    station: 'mark-recapture',
    board: 'Mark and recapture — instructions',
    boardFace: [-4.85, 2.425, 6.12],
    atBoard: [-4.85, 7.6],
    toDesk: [
      [-4, 7.6],
      [-4, 7.6],
    ],
    dials: [
      [[-4.8, 0.875, 7.05], 'mark-recapture-dial-marked', 'e', 1], // M 50 → 80
      [[-4.6, 0.875, 7.05], 'mark-recapture-dial-caught', 'e', 1], // C 50 → 80
    ],
    run: [-3.95, 0.875, 7.05],
    apparatus: [-4, 1.3, 6.1],
    toMonitor: [],
    monitor: [-4.05, 1.65, 5.805],
    steps: [3, 4, 5],
    compare: [],
  },
  {
    experiment: 'food-tests',
    scene: 'biology-lab',
    room: 'biology-lab',
    place: 'Played in Biology Laboratory',
    name: 'Tests for biological molecules',
    station: 'food-tests',
    board: 'Food tests — instructions',
    boardFace: [-3.15, 2.425, -1.12],
    atBoard: [-3.15, -2.6],
    toDesk: [
      [-4, -2.6],
      [-4, -2.6],
    ],
    dials: [
      [[-3.2, 0.875, -2.05], 'food-tests-dial-sample', 'e', 1], // sample A → B
      [[-3.4, 0.875, -2.05], 'food-tests-dial-test', 'e', 1], // iodine → Benedict’s
    ],
    run: [-4.05, 0.875, -2.05],
    apparatus: [-4, 1.3, -1.1],
    toMonitor: [],
    monitor: [-3.95, 1.65, -0.805],
    steps: [3, 4, 5],
    compare: ['colour', 'positive'],
  },
];

for (const b of BENCHES) {
  test(`${b.experiment}: Continue, read, dials, RUN, results against theory`, async ({ page }) => {
    test.setTimeout(240_000);
    const station = (pattern: string, timeout = 15_000) =>
      expect(page.locator('.debug-text')).toContainText(
        new RegExp(`Station:\\s+${b.room}/${b.station} ${pattern}`),
        { timeout },
      );
    const walk = async (aim: Aim, way: [number, number][]) => {
      for (const [x, z] of way) await approach(page, aim, x, z);
    };

    await page.goto('/');
    // An experiment in two topics is listed under each: the first will do.
    const item = page.locator(`.menu-catalog-item[data-experiment="${b.experiment}"]`).first();
    await page.getByRole('button', { name: 'Experiment catalog' }).click();
    // The catalog is built a slice a frame: at SwiftShader's few frames a second the last topics
    // (heat, gases, magnetism) come in after 5 s.
    await expect(item.locator('.menu-place')).toHaveText(b.place, { timeout: 30_000 });
    await expect(item.locator('.menu-run')).toHaveText('Not yet run to the end');

    const board = b.boardFace;
    const errors = await continueInto(
      page,
      sceneSave(b.scene ?? 'physics-lab', [b.atBoard[0], 0, b.atBoard[1]], board),
    );
    const aim = new Aim(page);
    await aim.sync();
    await expectDebug(page, 'Room', b.room);

    // 1. Read the board, walk to the desk, set the dials.
    await use(page, aim, board, `${b.room}/${b.station}-instructions`, 'Inspect');
    await expect(page.locator('.hud-toast').last()).toContainText(b.board);
    await walk(aim, b.toDesk);
    await station('configured .*step 1/6');
    for (const [target, id, key, times] of b.dials) {
      await dial(page, aim, target, `${b.room}/${id}`, key, times);
    }
    await station(`configured .*step ${b.steps[0]}/6`);

    // 2. RUN to the end.
    await use(page, aim, b.run, `${b.room}/${b.station}-run`, 'RUN');
    await station(`completed .*step ${b.steps[1]}/6`, 90_000);
    await aim.at(b.apparatus);
    await page.waitForTimeout(400);
    await shot(page, `${b.experiment}-1-run`);

    // 3. The monitor: the run's values read as their theory (the model is exact).
    await walk(aim, b.toMonitor);
    const panel = await openResults(page, aim, b.monitor, `${b.room}/${b.station}-monitor`);
    await expect(panel.locator('h2')).toContainText(b.name);
    await expect(panel.locator('h2')).toContainText('run 1 (completed)');
    for (const id of b.compare) {
      const row = panel.locator(`tr[data-result="${id}"]`);
      const theory = (await row.locator('.theory').textContent())?.trim() ?? '';
      expect(theory, id).toMatch(/\d/);
      await expect(row.locator('.measured'), id).toHaveText(theory);
    }
    // At the desk or the board's stand the station is the nearest: the step counts the monitor read.
    await station(`completed .*step ${b.steps[2]}/6`);
    await shot(page, `${b.experiment}-2-results`);

    // 4. Back in the menu (the game saves on leaving the page): the run is marked in the catalog.
    await page.reload();
    await page.getByRole('button', { name: 'Experiment catalog' }).click();
    await expect(item.locator('.menu-run')).toHaveText('Run completed');
    expect(errors).toEqual([]);
  });
}
