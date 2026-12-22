import type { CoreRawContent, LabPack } from '../game/content';
import type { Subject } from '../game/progressSummary';
import laboratories from './laboratories.json';
import open from './open-subjects.json';
import scenes from './scenes.json';

/**
 * The subjects a player finds in the game (user decision 2026-12-22: Physics only). The others'
 * laboratories are closed, not deleted: their content stays in these files, and nothing of it
 * reaches the registries — no door, scene, experiment, task or question. To open one again, add it
 * to `open-subjects.json` (docs/GAME.md, "Môn đang mở").
 */
export const OPEN_SUBJECTS = open as readonly Subject[];

type Named = { id: string };
type Tagged = { subject?: string };
type RoomJson = Named & { openings?: Tagged[]; placements: Tagged[] };

/** The rooms, scenes and experiments of the laboratories of subjects that are not `subjects`. */
export function closedIds(subjects: readonly Subject[]) {
  const closed = laboratories.filter((l) => !subjects.some((s) => s === l.type));
  const rooms = new Set(closed.flatMap((l) => l.rooms));
  return {
    rooms,
    experiments: new Set(closed.flatMap((l) => l.experiments)),
    scenes: new Set(scenes.filter((s) => s.rooms?.some((r) => rooms.has(r))).map((s) => s.id)),
  };
}

/** What carries a `subject` (a door, its sign, a stop of the teacher's round) goes with it. */
const kept = <T>(list: readonly T[], subjects: readonly Subject[]): T[] =>
  list.filter((entry) => {
    const { subject } = entry as Tagged;
    return subject === undefined || subjects.some((s) => s === subject);
  });

/** The bundled core content without the closed laboratories, their scenes and the ways to them. */
export function openCore(raw: CoreRawContent, subjects: readonly Subject[]): CoreRawContent {
  const closed = closedIds(subjects);
  return {
    ...raw,
    laboratories: (raw.laboratories as { type: Subject }[]).filter((l) =>
      subjects.includes(l.type),
    ),
    scenes: (raw.scenes as Named[]).filter((s) => !closed.scenes.has(s.id)),
    rooms: (raw.rooms as RoomJson[])
      .filter((r) => !closed.rooms.has(r.id))
      .map((r) => ({
        ...r,
        ...(r.openings && { openings: kept(r.openings, subjects) }),
        placements: kept(r.placements, subjects),
      })),
    npcs: (raw.npcs as { schedule: Tagged[] }[]).map((n) => ({
      ...n,
      schedule: kept(n.schedule, subjects),
    })),
  };
}

/**
 * The bundled lab pack without the closed subjects. Its items stay whole: a Physics bench uses one
 * of Biology's (`bio-sink-bench`), and an item nobody places is never drawn.
 */
export function openLab<T extends Omit<LabPack, 'models'>>(
  pack: T,
  subjects: readonly Subject[],
): T {
  const closed = closedIds(subjects);
  const open = (list: unknown) =>
    (list as { room: string }[]).filter((entry) => !closed.rooms.has(entry.room));
  return {
    ...pack,
    experiments: (pack.experiments as Named[]).filter((e) => !closed.experiments.has(e.id)),
    topics: kept(pack.topics as Tagged[], subjects),
    tasks: open(pack.tasks),
    placements: open(pack.placements),
  };
}

/** The bundled question banks of the open subjects' experiments. */
export function openQuestions(banks: readonly unknown[], subjects: readonly Subject[]): unknown[] {
  const closed = closedIds(subjects);
  return banks.filter((b) => !closed.experiments.has((b as Named).id));
}
