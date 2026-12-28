// Test helpers (imported only by *.test.ts files).
import { DEFAULT_LANGUAGE, type Language } from '../core/i18n';
import type { RunMode } from '../core/config';
import type { Vec3 } from '../core/math';
import { Logger, type LogLevel } from '../core/Logger';
import { MemorySaveStorage, type SaveStorage } from '../persistence/SaveSystem';
import { Game, type GameOptions } from './Game';
import { SUBJECTS } from './progressSummary';

export interface CapturedLog {
  level: LogLevel;
  channel: string;
  message: string;
}

export function captureLogger(level: LogLevel = 'debug'): { log: Logger; entries: CapturedLog[] } {
  const entries: CapturedLog[] = [];
  const log = Logger.create(level, (lvl, channel, message) =>
    entries.push({ level: lvl, channel, message }),
  );
  return { log, entries };
}

export interface TestGameOptions extends Partial<GameOptions> {
  /**
   * Language assumed when `storage` has none stored: English by default so the unit tests written
   * before Vietnamese became the first-visit language keep checking their English texts; pass
   * `null` to test the real first-visit default (Vietnamese).
   */
  defaultLanguage?: Language | null;
  /**
   * Run mode assumed when `storage` has none stored: 'hold' by default so the tests written before
   * auto-run became the default (2026-12-18) keep walking when no key is held; pass `null` to test
   * the real default (auto-run).
   */
  defaultRunMode?: RunMode | null;
}

/** Reads the given defaults for keys that have nothing stored, without writing to `storage`. */
function withDefaults(
  storage: SaveStorage,
  defaults: Readonly<Record<string, string>>,
): SaveStorage {
  return {
    read: (key) => {
      const value = storage.read(key);
      return value === null ? (defaults[key] ?? null) : value;
    },
    write: (key, value) => storage.write(key, value),
    remove: (key) => storage.remove(key),
  };
}

/** Boots the real game headless (no renderer, no DOM) with in-memory saves. */
export async function bootTestGame(options: TestGameOptions = {}) {
  const { defaultLanguage = DEFAULT_LANGUAGE, defaultRunMode = 'hold', ...gameOptions } = options;
  const entries: CapturedLog[] = [];
  const storage = gameOptions.storage ?? new MemorySaveStorage();
  const game = await Game.boot({
    // The attach-on-request policy the older tests assume; a test of attaching ahead asks for it.
    prepareDoorsAhead: false,
    // Every subject, the closed ones too: their content stays tested. `openSubjects: OPEN_SUBJECTS`
    // gives the game as a player finds it.
    openSubjects: SUBJECTS,
    logSink: (level, channel, message) => entries.push({ level, channel, message }),
    ...gameOptions,
    storage: withDefaults(storage, {
      ...(defaultLanguage === null ? {} : { 'simlab.settings.language': defaultLanguage }),
      ...(defaultRunMode === null ? {} : { 'simlab.settings.runMode': defaultRunMode }),
    }),
  });
  return { game, storage, logs: entries };
}

/** Lets pending promise continuations (async scene loads) run. */
export const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Turns the player so the view ray passes through `target`. */
/**
 * Plays frames until no action acted out is playing (Phase H-3): the player's moves and presses
 * wait for one, as they do in play (at most 10 s: a step up to its target and a sequence).
 */
export function untilIdle(game: Game): void {
  for (let i = 0; i < 600 && game.actions.busy; i++) game.update(1 / 60);
}

/**
 * The cleanroom entry up to its gear: the rules read, the hands washed with the one press at the
 * basin (the coat goes on clean hands). The player is put back where they stood.
 */
export function washHands(game: Game): void {
  const at = [...game.state.player.position] as Vec3;
  game.interaction.perform('preparation-room/notice-board', 'inspect');
  untilIdle(game);
  placePlayer(game, [-0.45, 0, -7.6]);
  game.interaction.perform('cleanroom-corridor/wash-basin', 'do-steps');
  for (let i = 0; i < 1200 && game.procedures.running; i++) game.update(1 / 60);
  placePlayer(game, at);
}

/**
 * Performs `actionId` on `targetId` as E does (`interaction.perform`) and, when it starts a
 * two-handed action (a fit, a hang, a plug-in, a load: `ActionSequence.twoHand`), plays frames
 * until it has finished — the step up, the hands, the piece seated, the hands back (at most 10 s).
 * Any other action is only performed (no frame passes). True if it was performed.
 */
export function actToEnd(game: Game, targetId: string, actionId: string): boolean {
  const done = game.interaction.perform(targetId, actionId);
  for (let i = 0; i < 600 && game.actions.current?.sequence.twoHand; i++) game.update(1 / 60);
  return done;
}

export function lookAt(game: Game, target: Readonly<Vec3>): void {
  const p = game.state.player;
  const dx = target[0] - p.position[0];
  const dy = target[1] - (p.position[1] + p.eyeHeight);
  const dz = target[2] - p.position[2];
  p.yaw = Math.atan2(-dx, -dz);
  p.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}

export function placePlayer(game: Game, position: Vec3, yaw = 0, pitch = 0): void {
  const p = game.state.player;
  p.position = [...position];
  p.yaw = yaw;
  p.pitch = pitch;
}

/**
 * The bundled content with the Chemistry Lab's titration bench as the 2D-workspace tests knew it
 * (the shipped one is physical since Phase B): the `titration-stand` rig at the station, none of
 * the physical bench's glassware. For tests that use the titration as a workspace fixture.
 */
export function withTitrationRig<T>(raw: T): T {
  const rooms = (raw as unknown as { rooms: { id: string; placements: Placement[] }[] }).rooms;
  const lab = rooms.find((r) => r.id === 'chemistry-lab');
  if (!lab) return raw;
  lab.placements = lab.placements
    .filter((p) => p.params?.station !== 'titration')
    .map((p) =>
      p.id === 'titration'
        ? { ...p, item: 'titration-stand', params: { experimentId: 'acid-base-titration' } }
        : p,
    );
  // The physical bench's guided task names its glassware: it goes with it.
  const withTasks = raw as unknown as { tasks?: { id: string }[] };
  if (withTasks.tasks)
    withTasks.tasks = withTasks.tasks.filter((t) => t.id !== 'titration-by-hand');
  return raw;
}
interface Placement {
  id: string;
  item: string;
  params?: Record<string, unknown>;
}

/**
 * The bundled content with the titration as the 2D workspace it was before Phase B (its rig at the
 * station, its four pieces, no tap drive, the flask set on the stand): for the tests of the 2D
 * titration workspace, which stays in the code as the content's way back (contract §10).
 */
export function withTitrationWorkspace<T>(raw: T): T {
  withTitrationRig(raw);
  type Step = { id: string; onto: string; by?: string; after?: string[] };
  type Def = {
    id: string;
    presentation: string;
    workspace: {
      pieces: { id: string }[];
      materials: { id: string }[];
      setup: Step[];
      drive?: unknown;
    };
  };
  const def = (raw as unknown as { experiments: Def[] }).experiments.find(
    (e) => e.id === 'acid-base-titration',
  );
  if (!def) return raw;
  def.presentation = '2d-workspace';
  const w = def.workspace;
  delete w.drive;
  w.pieces = w.pieces.filter((p) => ['stand', 'burette', 'flask', 'pipette'].includes(p.id));
  w.materials = w.materials.filter((m) => !m.id.startsWith('pipette-'));
  for (const step of w.setup) {
    delete step.by;
    if (step.id === 'tile') step.onto = 'stand';
  }
  return raw;
}
