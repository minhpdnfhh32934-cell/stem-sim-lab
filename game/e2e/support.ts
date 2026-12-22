import { readFileSync } from 'node:fs';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { SAVE_VERSION } from '../src/persistence/saveData';
import { NEW_GAME_S } from '../src/world/clock';

// Shared helpers for walking and aiming in the real app. State is read from the dev debug panel;
// aiming uses the exact mouse deltas sent (0.0025 rad per pixel, config default) from the actual
// position. Not a spec file: Playwright only collects *.spec.ts.

export const SENSITIVITY = 0.0025;
export const EYE_HEIGHT = 1.75 * 0.93; // default character (male researcher)
export type Vec3 = [number, number, number];

/** RGB of one screen pixel: a 1×1 screenshot, decoded by the browser. */
export async function pixel(page: Page, x: number, y: number): Promise<number[]> {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
  return page.evaluate(
    async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no 2D canvas');
      context.drawImage(image, 0, 0);
      return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    },
    `data:image/png;base64,${png.toString('base64')}`,
  );
}

export async function expectDebug(page: Page, label: string, value: string, timeout = 15_000) {
  await expect(page.locator('.debug-text')).toContainText(new RegExp(`${label}:\\s+${value}`), {
    timeout,
  });
}

/**
 * How long to wait for a pendulum run's end (ms). A frame advances the game by at most 0.1 s
 * (main.ts MAX_FRAME_S): below 10 frames a second the game's time runs slower than the clock's.
 * In the tall-rig corner, open to the hall since Phase N1, SwiftShader draws 4–7 frames a second,
 * and three swings of 1–1.5 m (6–7.5 s) took 15–19 s, past the usual 15 s.
 */
export const PENDULUM_RUN_MS = 60_000;

/** How long a walk-through door may stay "preparing" before it stands open (ms; `walkThrough`). */
export const DOOR_OPEN_MS = 60_000;

/**
 * Waits until the game has run a frame since the last input. It reads at most one press of a key
 * per frame (`InputState`), so a second click of the same key must come after the frame that read
 * the first. A fixed pause is not enough: under the software renderer, with the page idle and the
 * GPU process busy, a frame can take longer than 80 ms, and two clicks then counted as one.
 */
/**
 * Captures the mouse at `at` (inside the viewport) as a click on the scene there does. Freeing
 * the mouse pauses the game (P1), and the pause dialog covers the middle (P3.1): then Resume —
 * which has the focus — is pressed with Enter (a key press is the gesture pointer lock needs), the
 * mouse left at `at`, and Tab starts from the scene again, as it does after a click on it.
 */
export async function captureAt(page: Page, at: { x: number; y: number }) {
  await afterFrame(page); // a freed mouse pauses the game in this frame
  if (await page.locator('.pause').isVisible()) {
    await page.mouse.move(at.x, at.y);
    const resume = page.locator('.pause-panel .menu-button.primary');
    await expect(resume).toBeFocused();
    await page.keyboard.press('Enter');
    await page.locator('.viewport').evaluate((view: HTMLElement) => {
      view.tabIndex = -1; // Tab's starting point where a click on the scene puts it
      view.focus({ preventScroll: true });
      view.blur();
      view.removeAttribute('tabindex');
    });
  } else {
    await page.locator('.viewport').click({ position: at });
  }
  await expect.poll(() => page.evaluate(() => document.pointerLockElement !== null)).toBe(true);
}

/**
 * Waits until the game has run a frame. Frames come every 1000/cap ms under the frame-rate cap
 * (Settings, P3.3; 60 FPS when none is stored), so two of those intervals pass; with no cap (0)
 * every display frame is one.
 */
export async function gameFrame(page: Page) {
  await afterFrame(page);
  // Nothing stored: the default cap, 60 FPS (src/persistence/settings.ts DEFAULT_FRAME_CAP).
  const stored = await page.evaluate(() => localStorage.getItem('simlab.settings.frameCap'));
  const cap = stored === null ? 60 : Number(stored);
  if (cap > 0) await page.waitForTimeout((2 * 1000) / cap);
}

export async function afterFrame(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
}

// The Physics scene's doors to the hub (inter-scene, unchanged by Phase N11: the gallery's hub door
// and the hub's door to it), their centres. Every point of the Physics wing (Phase N11: the
// gallery, Kinematics, Electricity, the field booth) is worked out in e2e/station.ts from its
// placements and the stations' frames; the projectile launcher's own points are byHand's
// LAUNCHER_HAND.
export const RANGE = 'physics-lab';
export const PROJECTILE_TARGETS = {
  labDoor: [-4.95, 1.05, 0],
  hubDoorPhysics: [12.95, 1.05, -3],
} satisfies Record<string, Vec3>;
const LAUNCH_HEIGHT = 0.59; // ball's lowest point above the floor at launch (0.62 − 0.03)

/** Closed-form flight from the launch height (what the results panel calls theory). */
export function projectileTheory(v: number, angleDeg: number, g: number) {
  const a = (angleDeg * Math.PI) / 180;
  const vy = v * Math.sin(a);
  const time = (vy + Math.sqrt(vy * vy + 2 * g * LAUNCH_HEIGHT)) / g;
  return { time, range: v * Math.cos(a) * time };
}

// The pendulum, by hand since Phase N2; on its gantry's floor bay in the Oscillations & Waves room
// since N11 phase 3 (2026-12-15): its points are e2e/station.ts `PENDULUM`'s.
/** T/T₀ for a release from rest at 30°: 2K(sin 15°)/π, from tables of K. */
export const PERIOD_RATIO_30 = 1.0174087976;

/** Period (s) of the ideal pendulum released from rest at 30° (written out independently). */
export const pendulumPeriod30 = (length: number, g: number) =>
  2 * Math.PI * Math.sqrt(length / g) * PERIOD_RATIO_30;

// The free-fall tower (by hand since Phase N3; Phase N11: on its floor bay in Kinematics): its
// points, its assembly as a save and its by-hand actions are in e2e/byHand.ts (TOWER_HAND,
// towerStates); its entity id here.
export const TOWER = 'phys-kinematics/tower';
/** Fall time (s) from rest through h at g, no air (written out independently of the game). */
export const fallTime = (h: number, g: number) => Math.sqrt((2 * h) / g);

// The spring stand (Hooke's law), by hand since Phase N3 (e2e/byHand.ts: its pieces, its walk); on
// its floor bay in the Dynamics room since N11 phase 2a (2026-12-14).
export const SPRING = 'phys-dynamics/spring';
/**
 * How long to wait for a spring run's end (ms): it ends at rest, its swing under 0.1 % of the rest
 * extension (spring.ts SPRING_SETTLED), 8–12 s of game time from y₀ = 0.1 m at ζ = 0.1, slower
 * than the clock below 10 frames a second (PENDULUM_RUN_MS).
 */
export const SPRING_RUN_MS = 120_000;

/** Yaw and pitch (radians, the game's convention: yaw 0 faces −Z) from a standing point. */
export function lookAngles(from: Vec3, point: Vec3): [number, number] {
  const dx = point[0] - from[0];
  const dy = point[1] - (from[1] + EYE_HEIGHT);
  const dz = point[2] - from[2];
  return [Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))];
}

/**
 * A save of the current version (`SAVE_VERSION`, imported: no migration runs on it; v18 since Phase
 * N11) in its full current shape, of a player in the Physics scene (the wing: the gallery,
 * Kinematics, Electricity, the field booth) at `stand` looking at `look`, with `entityStates`
 * named by the wing's ids (`phys-kinematics/tower`, …). Never an older version: migrations may move
 * the player (v6 and v7 put a player inside a lab at its door, v13 and v18 one in the Physics scene
 * at its hub door, every pose there having moved in Phases N1 and N11). What the v9–v12 migrations
 * add is written here: the time of day 08:00 (a new game's hour), no test papers, no marks, no squad
 * called; v18's one-time notices are none (`progression.notices` left out).
 */
export function labSave(stand: Vec3, look: Vec3, entityStates: object = {}) {
  const [yaw, pitch] = lookAngles(stand, look);
  return {
    version: SAVE_VERSION,
    savedAt: '2026-11-03T00:00:00.000Z',
    player: {
      characterId: 'researcher-male',
      sceneId: 'physics-lab',
      position: stand,
      yaw,
      pitch,
      equipment: [] as string[],
      inventory: { stacks: [] as unknown[], selected: 0 },
    },
    world: { entityStates, containers: {}, objects: {}, clockS: NEW_GAME_S },
    progression: {
      completedExperiments: [] as string[],
      procedures: {},
      tasks: { active: null, done: [] as string[] },
      papers: [] as unknown[],
      calls: {},
      scores: [] as unknown[],
    },
  };
}

/**
 * Continue from the main menu into `save` — the game's own load path, no developer jump. The
 * first page load finds the save; later loads keep what the game itself saved since. Returns
 * the list console errors land in.
 */
export async function continueFrom(page: Page, save: object): Promise<string[]> {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(
    ({ key, value }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    },
    { key: 'simlab.save.slot-1', value: JSON.stringify(save) },
  );
  await page.goto('/');
  await menuContinue(page);
  await expectDebug(page, 'Scene', 'physics-lab');
  await expectDebug(page, 'Phase', 'playing');
  return errors;
}

/**
 * Where the player stands, to the millimetre (the panel's `Position mm:` line): aims are worked
 * from it, and the centimetres of `Position:` put a view up to 5 mm aside at the target (enough
 * to miss the resonance tube's rule, its 1 cm edge towards the player).
 */
export async function position(page: Page): Promise<Vec3> {
  const text = await page.locator('.debug-text').innerText();
  const p =
    /Position mm:\s+(-?[\d.]+), (-?[\d.]+), (-?[\d.]+) m/.exec(text) ??
    /Position:\s+(-?[\d.]+), (-?[\d.]+), (-?[\d.]+) m/.exec(text);
  if (!p) throw new Error(`debug panel not readable:\n${text}`);
  return [Number(p[1]), Number(p[2]), Number(p[3])];
}

/** Tracks the view direction: known after spawn or `sync()`, then plus the mouse deltas sent. */
export class Aim {
  yaw = 0; // a new game's spawn faces north (−Z)
  pitch = 0;
  constructor(private readonly page: Page) {}

  /**
   * Takes the direction from the debug panel, e.g. after a door set it: its `Look exact:` line (a
   * thousandth of a degree), or the whole degrees of `Look:` on a panel without it.
   */
  async sync(): Promise<void> {
    await this.page.waitForTimeout(300); // 4 Hz debug text
    const text = await this.page.locator('.debug-text').innerText();
    const look =
      /Look exact:\s+yaw (-?[\d.]+)°\s+pitch (-?[\d.]+)°/.exec(text) ??
      /Look:\s+yaw (-?\d+)°\s+pitch (-?\d+)°/.exec(text);
    if (!look) throw new Error(`debug panel not readable:\n${text}`);
    this.yaw = (Number(look[1]) * Math.PI) / 180;
    this.pitch = (Number(look[2]) * Math.PI) / 180;
  }

  async to(yaw: number, pitch: number): Promise<void> {
    // The short way round: yaw ± 2π is the same view, and a long turn swings a held object round.
    yaw = this.yaw + Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    // Pointer-lock deltas come from mouse moves inside the viewport, so a big turn (e.g. 180°,
    // 1257 px) goes in steps, re-capturing the mouse at the centre before each. In a visible
    // window the first delta is measured from the window's centre, so that is where moves start.
    // The deltas the page is handed are counted, not assumed: the first after a re-capture can
    // carry more than was sent (−853 px for −759, the GPU bench at High, G-2), so the turn
    // goes on until what arrived adds up to it.
    const center = await this.page.evaluate(() => {
      const w = window as unknown as { aimMoved?: [number, number] };
      if (!w.aimMoved) {
        const moved: [number, number] = [0, 0];
        w.aimMoved = moved;
        document.addEventListener('mousemove', (event) => {
          if (!document.pointerLockElement) return;
          moved[0] += event.movementX;
          moved[1] += event.movementY;
        });
      }
      return { x: Math.floor(window.innerWidth / 2), y: Math.floor(window.innerHeight / 2) };
    });
    // Where the mouse is from the centre since this turn captured it; a correction moves on from
    // there (capturing again so soon after would be refused by the browser).
    let at: { x: number; y: number } | null = null;
    for (let step = 0; step < 8; step++) {
      const dx = Math.round((this.yaw - yaw) / SENSITIVITY);
      const dy = Math.round((this.pitch - pitch) / SENSITIVITY);
      // A turn of nothing still takes its step (a capture, a game frame): two presses aimed at the
      // same control must not land in one frame.
      if (step > 0 && dx === 0 && dy === 0) return;
      const sx = Math.max(-600, Math.min(600, dx));
      const sy = Math.max(-300, Math.min(300, dy));
      if (!at || Math.abs(at.x + sx) > 600 || Math.abs(at.y + sy) > 300) {
        await this.page.evaluate(() => document.exitPointerLock());
        await expect.poll(() => this.page.evaluate(() => document.pointerLockElement)).toBeNull();
        await captureAt(this.page, center);
        at = { x: 0, y: 0 };
      }
      await this.page.evaluate(() => {
        const moved = (window as unknown as { aimMoved: [number, number] }).aimMoved;
        moved[0] = 0;
        moved[1] = 0;
      });
      at = { x: at.x + sx, y: at.y + sy };
      await this.page.mouse.move(center.x + at.x, center.y + at.y, { steps: 12 });
      // Freeing the mouse (the next step, or the next turn) pauses the game, and a pause drops look
      // movement no game frame has read yet: let one read it first.
      await gameFrame(this.page);
      const [mx, my] = await this.page.evaluate(
        () => (window as unknown as { aimMoved: [number, number] }).aimMoved,
      );
      this.yaw -= mx * SENSITIVITY;
      this.pitch -= my * SENSITIVITY;
    }
  }

  /** Looks at a world point from where the player stands: `from`, or read from the panel. */
  async at(point: Vec3, from?: Vec3): Promise<void> {
    if (!from) await this.page.waitForTimeout(300); // let the 4 Hz debug text catch up
    await this.to(...lookAngles(from ?? (await position(this.page)), point));
  }
}

/** Holds `key` until the position satisfies `done` (closed loop: works at any frame rate). */
export async function walkUntil(page: Page, key: string, done: (p: Vec3) => boolean) {
  await page.keyboard.down(key);
  await expect
    .poll(async () => done(await position(page)), { timeout: 30_000, intervals: [50] })
    .toBe(true);
  await page.keyboard.up(key);
}

/**
 * Walks towards a floor point (x, z) in short taps of W until within `within` metres: holding the
 * key can overshoot by ~0.6 m (4 Hz debug text), a 120 ms tap by ~0.25 m at most.
 */
export async function approach(page: Page, aim: Aim, x: number, z: number, within = 0.3) {
  await actionOver(page); // a two-handed fit's hands still coming back hold the player
  // Metres a millisecond of W moved last time, coasting included: at SwiftShader's few frames a
  // second a 120 ms tap moved centimetres (pendulum.spec spent 56 s on 5 m). Walking speed first.
  let rate = 2.2 / 1000;
  for (let i = 0; i < 80; i++) {
    const p = await position(page);
    const left = Math.hypot(p[0] - x, p[2] - z);
    if (left < within) return;
    // Aimed again each tap: one aim at the start missed the point when a collider pushed the
    // player aside, and walked on past it (preparation.spec, the glove dispenser to the door).
    await aim.at([x, EYE_HEIGHT, z], p);
    // Held for half the way left at the rate measured, so never past the point.
    const held = Math.min(3000, Math.max(120, left / 2 / rate));
    await page.keyboard.down('w');
    await page.waitForTimeout(held);
    await page.keyboard.up('w');
    await page.waitForTimeout(300); // debug text refresh
    const q = await position(page);
    const moved = Math.hypot(q[0] - p[0], q[2] - p[2]);
    if (moved > 0.02) rate = moved / held; // pushed aside or blocked: the last rate stands
  }
  throw new Error(`did not reach (${x}, ${z})`);
}

/**
 * Waits until no action acted out is playing (Phase H-3: the player's presses wait for one). The
 * debug panel refreshes at 4 Hz: a press just made shows its action only after a refresh.
 */
export async function handsFree(page: Page) {
  await page.waitForTimeout(300);
  await actionOver(page);
}

/**
 * Waits until the action playing has ended, without `handsFree`'s pause for a refresh: for after a
 * wait that has already seen it take effect. A two-handed fit, hang or plug-in takes its piece from
 * the hand (Holding: —) as it is seated; the hands then come back, holding the player, and a press
 * meanwhile is not read.
 */
export async function actionOver(page: Page) {
  await expectDebug(page, 'Action', '—');
}

/**
 * Aims at a target, checks it is the one in focus and what the prompt offers, presses the key the
 * prompt shows for it (E, or G when it is the second action: on an assembled apparatus Assemble
 * takes E and its own run, a display's SCAN key or a lamp, comes second) — and waits for the game to
 * read it: the next aim frees the mouse, which pauses the game, and a pause drops a press no frame
 * has read yet (at a few frames per second, RUN was lost that way).
 */
export async function use(page: Page, aim: Aim, target: Vec3, entityId: string, label: string) {
  await handsFree(page);
  await aim.at(target);
  await expectDebug(page, 'Focus', entityId);
  await expect(page.locator('.hud-prompt')).toContainText(label);
  await page.keyboard.press(await keyFor(page, label));
  await afterFrame(page);
}

/** The key the HUD prompt shows before `label`: 'g' for the second key (G), else 'e'. */
export async function keyFor(page: Page, label: string): Promise<'e' | 'g'> {
  const key = await page.locator('.hud-prompt').evaluate((prompt, wanted) => {
    let shown = '';
    for (const child of Array.from(prompt.children)) {
      if (child.tagName === 'KBD') shown = child.textContent;
      else if (child.textContent.includes(wanted)) return shown;
    }
    return '';
  }, label);
  return key.trim().toUpperCase() === 'G' ? 'g' : 'e';
}

/** Starts a new game with the default character; returns the list console errors land in. */
export async function newGame(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await menuNewGame(page);
  await expectDebug(page, 'Scene', 'preparation-room');
  await expectDebug(page, 'Phase', 'playing');
  return errors;
}

// ---- results panel (run history, comparison, CSV) ---------------------------------------------

export async function expectStation(
  page: Page,
  station: string,
  pattern: string,
  timeout?: number,
) {
  await expectDebug(page, 'Station', `${station} ${pattern}`, timeout);
}

/** A screenshot without the developer overlay (its own F3 toggle hides and shows it). */
export async function shot(page: Page, name: string) {
  await page.keyboard.press('F3');
  await expect(page.locator('.debug')).toBeHidden();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `test-results/${name}.png` });
  await page.keyboard.press('F3');
  await expect(page.locator('.debug')).toBeVisible();
}

/** Turns a dial `times` clicks: E raises, F lowers; each click read in its own frame. */
export async function dial(
  page: Page,
  aim: Aim,
  target: Vec3,
  id: string,
  key: 'e' | 'g',
  times: number,
) {
  await aim.at(target);
  await expectDebug(page, 'Focus', id);
  for (let i = 0; i < times; i++) {
    await page.keyboard.press(key);
    await afterFrame(page);
  }
}

/** Looks at the results monitor and opens the results (E). */
export async function openResults(
  page: Page,
  aim: Aim,
  monitor: Vec3,
  id: string,
): Promise<Locator> {
  await aim.at(monitor);
  await expectDebug(page, 'Focus', id);
  await page.keyboard.press('e');
  const panel = page.locator('.results-panel');
  await expect(panel).toBeVisible();
  return panel;
}

/**
 * Frees the mouse to tick runs and press buttons, as Esc does for a player. Playwright's Escape
 * reaches the page but does not make headless Edge release the pointer (the browser's own Esc
 * handling is not on the automation input path), so tests release it this way.
 */
export async function freeMouse(page: Page) {
  await page.evaluate(() => document.exitPointerLock());
  await expect.poll(() => page.evaluate(() => document.pointerLockElement === null)).toBe(true);
}

/** Exports a run with its CSV button; returns the downloaded file's name and content. */
export async function exportRun(page: Page, panel: Locator, run: number) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: `Export run ${run} as CSV` }).click(),
  ]);
  return { name: download.suggestedFilename(), text: readFileSync(await download.path(), 'utf8') };
}

export function readCsv(text: string) {
  expect(text.endsWith('\r\n')).toBe(true);
  const lines = text.slice(0, -2).split('\r\n');
  const meta = lines.filter((l) => l.startsWith('#'));
  const header = (lines[meta.length] ?? '').split(',');
  const rows = lines.slice(meta.length + 1).map((l) => l.split(',').map(Number));
  return { meta, header, rows };
}

// ---- walk-through doors -----------------------------------------------------------------------

/** The player's position in the campus frame (debug `Campus:` line, 2 decimals). */
export async function campus(page: Page): Promise<Vec3> {
  const text = await page.locator('.debug-text').innerText();
  const p = /Campus:\s+(-?[\d.]+), (-?[\d.]+), (-?[\d.]+) m/.exec(text);
  if (!p) throw new Error(`debug panel not readable:\n${text}`);
  return [Number(p[1]), Number(p[2]), Number(p[3])];
}

/**
 * Opens the walk-through door in focus with E (its prompt `label`), waits until it stands open,
 * then holds W until the player is in scene `to` and `done` holds (scene-local position). While
 * walking it samples the campus position each time the panel shows a new one (about 4 Hz): it must
 * go steadily on — never back, and between two samples never farther than walking covers in the
 * real time between them (+ 0.2 s: the panel refreshes on a frame, and the poll sees it late)
 * plus 0.2 m, and never more than 1 m: never a teleport (one moves a door's 2.3 m or more at
 * once) — with the view untouched, and the scene must switch on the way. Returns the samples.
 */
export async function walkThrough(
  page: Page,
  { label, to, done }: { label: string; to: string; done: (p: Vec3) => boolean },
): Promise<Vec3[]> {
  const WALK = 2.2; // m/s, the configured walking speed
  const STEP_CAP = 1; // m
  await expect(page.locator('.hud-prompt')).toContainText(label);
  await handsFree(page);
  const from = /Scene:\s+(\S+)/.exec(await page.locator('.debug-text').innerText())?.[1];
  await page.keyboard.press('e');
  // Both leaves, one by one, once the scene behind is ready (a door waits, "preparing", while it is
  // attached and its shaders compiled): the Physics hall (Phase N1) compiles ~1400 objects there,
  // 6.7 s on SwiftShader alone (11 s from E to open) and past 15 s with three workers. The wait is
  // written out, so a slower door stays visible.
  const pressed = Date.now();
  await expectDebug(page, 'Doors', String.raw`\S+ open 1\.00 1\.00`, DOOR_OPEN_MS);
  const opened = `door to ${to} open ${((Date.now() - pressed) / 1000).toFixed(1)} s after E`;
  test.info().annotations.push({ type: 'door-open', description: opened });
  process.stdout.write(`${opened}\n`);
  await page.waitForTimeout(300); // the 4 Hz panel shows the view as it is now
  const look = /Look:\s+(.*)/.exec(await page.locator('.debug-text').innerText())?.[1];
  const samples: Vec3[] = [await campus(page)];
  const seen: number[] = [Date.now()];
  const scenes = new Set<string>();
  await page.keyboard.down('w');
  await expect
    .poll(
      async () => {
        const now = await page.locator('.debug-text').innerText();
        const c = await campus(page);
        const last = samples.at(-1)!;
        if (c.some((v, i) => v !== last[i])) {
          samples.push(c);
          seen.push(Date.now());
        }
        scenes.add(/Scene:\s+(\S+)/.exec(now)?.[1] ?? '?');
        expect(/Look:\s+(.*)/.exec(now)?.[1]).toBe(look);
        return /Scene:\s+(\S+)/.exec(now)?.[1] === to && done(await position(page));
      },
      { timeout: 30_000, intervals: [50] },
    )
    .toBe(true);
  await page.keyboard.up('w');
  expect([...scenes]).toEqual([from, to]);
  const first = samples[0]!;
  const along = (p: Vec3) => Math.hypot(p[0] - first[0], p[2] - first[2]);
  for (let i = 1; i < samples.length; i++) {
    const [a, b] = [samples[i - 1]!, samples[i]!];
    // The time between two samples is seen through a 50 ms poll that itself takes time.
    // Capped at 1 m (SwiftShader steps measured up to 0.70 m) so that a long gap between samples
    // never lets a door-sized jump (2.3 m or more) through.
    const limit = Math.min(WALK * ((seen[i]! - seen[i - 1]!) / 1000 + 0.2) + 0.2, STEP_CAP);
    expect(Math.hypot(b[0] - a[0], b[2] - a[2]), `sample ${i}`).toBeLessThanOrEqual(limit);
    expect(along(b), `sample ${i}`).toBeGreaterThanOrEqual(along(a) - 0.02);
  }
  return samples;
}

/** Waits until every door is closed and only the current scene is left resident. */
export async function doorsClosed(page: Page, scene: string) {
  await expectDebug(page, 'Doors', '—');
  await expectDebug(page, 'Resident', `${scene}\n`);
}

/** Turns to a door and walks towards it until it is in focus (it may not be in reach yet). */
export async function walkToDoor(page: Page, aim: Aim, door: Vec3, entityId: string) {
  await aim.sync();
  await aim.at(door);
  await page.keyboard.down('w');
  await expectDebug(page, 'Focus', entityId);
  await page.keyboard.up('w');
}

/**
 * The bench's `gpu-fullscreen` project: the browser window made fullscreen through CDP (Edge ignores
 * --start-fullscreen and --kiosk under Playwright), so the page covers the whole display. Does
 * nothing in other projects.
 */
export async function fullscreenWindow(page: Page, project: string): Promise<void> {
  if (project !== 'gpu-fullscreen') return;
  const cdp = await page.context().newCDPSession(page);
  const { windowId } = (await cdp.send('Browser.getWindowForTarget')) as { windowId: number };
  await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'fullscreen' } });
  await expect
    .poll(() => page.evaluate(() => innerWidth === screen.width && innerHeight === screen.height))
    .toBe(true);
}

// ---- the menu's Play (Phú 2026-11-12): Play → Single player → New game / Continue -------------

/** Opens the menu's Settings page (Phú 2026-11-12: a page of its own, in place of the panel), on
 * one of its sections (the settings show one at a time, as a game's do). */
export async function openSettings(
  page: Page,
  section: 'general' | 'graphics' | 'controls' | 'sound' = 'general',
): Promise<void> {
  await page.locator('.menu-settings-open').click();
  await expect(page.locator('.settings-page')).toBeVisible();
  await settingsSection(page, section);
}

/** Shows one section of the settings (in the menu's page or the pause menu). */
export async function settingsSection(
  page: Page,
  section: 'general' | 'graphics' | 'controls' | 'sound',
): Promise<void> {
  await page.locator('.settings-tab[data-section="' + section + '"]').click();
}

/** Back from the menu's Settings page to its panel, if it is open. */
export async function closeSettings(page: Page): Promise<void> {
  const open = page.locator('.settings-page:not(.hidden)');
  if ((await open.count()) > 0) await open.locator('.stage-back').click();
}

/** Opens Play's Single player page from the menu's panel (in English or Vietnamese). */
export async function openSolo(page: Page): Promise<void> {
  await closeSettings(page);
  await page.getByRole('button', { name: /^(Play|Chơi)$/ }).click();
  await page.getByRole('button', { name: /^(Single player|Chơi đơn)/ }).click();
}

/** The menu's way into a new single-player game (on once the entering effect has gone). */
export async function menuNewGame(page: Page): Promise<void> {
  await openSolo(page);
  await page.getByRole('button', { name: /^(New game|Chơi mới)$/ }).click();
  await entered(page);
}

/** The entering effect played to its end (its white light gone): the world is what shows. */
async function entered(page: Page): Promise<void> {
  await expect(page.locator('.enter-transition')).toHaveCount(0, { timeout: 120_000 });
}

/** The menu's way into the last single-player game. */
export async function menuContinue(page: Page): Promise<void> {
  await openSolo(page);
  await page.getByRole('button', { name: /^(Continue|Chơi tiếp)$/ }).click();
  await entered(page);
}

/** Back from Play's pages to the menu's panel. */
export async function closePlay(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
}

/** Opens Play's Multiplayer page from the menu's panel. */
export async function openMultiplayer(page: Page): Promise<void> {
  await closeSettings(page);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: /^Multiplayer/ }).click();
  await expect(page.locator('.multiplayer')).toBeVisible();
}

/**
 * Keeps `save` as this browser's own game of the room named `room` (its list and its save, set
 * before the page's first load): making or joining a room of that name plays on in it.
 */
export async function seedRoomSave(page: Page, room: string, save: object): Promise<void> {
  await page.addInitScript(
    ({ room, value }) => {
      if (localStorage.getItem('simlab.saves') !== null) return;
      const at = '2026-11-12T08:00:00.000Z';
      const slot = { id: 'room-1', kind: 'room', n: 1, room: { name: room, id: 'OLD234' } };
      localStorage.setItem(
        'simlab.saves',
        JSON.stringify({ version: 1, slots: [{ ...slot, createdAt: at, playedAt: at }] }),
      );
      localStorage.setItem('simlab.save.room-1', value);
    },
    { room, value: JSON.stringify(save) },
  );
}

/** The ID of the LAN room the page is in (from the debug panel's Players line). */
export async function roomIdOf(page: Page): Promise<string> {
  await expectDebug(page, 'Players', '[A-Z0-9]{6} ');
  const text = await page.locator('.debug-text').innerText();
  return /Players:\s+([A-Z0-9]{6}) /.exec(text)?.[1] ?? '';
}

/**
 * The game's one canvas, in `.viewport`, and no other but the menu's live background's (its own
 * canvas in `.menu-live-scene`, shown unless at Low: a real GPU gets Medium, SwiftShader Low) — as
 * pause.spec counts them (d2cb017).
 */
export async function expectOneGameCanvas(page: Page) {
  await expect(page.locator('.viewport canvas')).toHaveCount(1);
  await expect
    .poll(async () => {
      const live = await page.locator('.menu-live-scene canvas').count();
      return (await page.locator('canvas').count()) - live;
    })
    .toBe(1);
}
