import type { Texts } from '../../core/i18n';
import type { Vec3 } from '../../core/math';
import {
  MOUNTING,
  WIRING,
  type ExperimentDefinition,
  type GuideKey,
  type SetupStep,
} from '../../simulation/experiment';
import type { Placement, RoomDefinition } from '../../world/definitions';
import {
  guideSettings,
  neededPieces,
  optionalPiece,
  resultsPieceOf,
  runPieceOf,
  settingChoices,
  settingMilestone,
  settingName,
  settingValue,
  skippableSteps,
} from '../experiment/guideCard';
import {
  computeStagingLayout,
  DEFAULT_BENCH_SIZE,
  STAGED_KEY,
  type StagingSlot,
} from '../experiment/stationLayout';
import type { StationView } from '../experiment/StationSystem';
import { AT_WORK_KEY } from '../experiment/workPositions';
import { WORK_SNAP_M } from '../interaction/hold';
import type { ItemDefinition } from '../item';
import type { TaskDefinition, TaskStep } from '../task/task';
import { CABINET_PARAM, OUT_KEY, parseShelf, SHELF_PARAM, storeKind } from './stock';

// What the wall screen shows of an experiment, and the guided task it generates (Phase N2,
// docs/phase-n2-design.md §2.2): pure, from the definition and the room's placements only — the
// pieces bound to the station (`params.station`, `params.piece`), the shelves they are kept on
// (`params.shelf`), the fixed bench/station-relative staging layout (`stationLayout.ts`), the
// setup steps and the procedure — never branching on an experiment id. A guide only shows: every
// step is done by the rules and ticked from the real state, so work done without it ticks it too (D7).

type WorkspacePiece = NonNullable<ExperimentDefinition['workspace']>['pieces'][number];

/** One line of an experiment's equipment. */
export interface GuideEquipment {
  /** The workspace piece it is (by hand), or none (an item at a desk station). */
  readonly piece: WorkspacePiece | null;
  readonly item: ItemDefinition | null;
  /** How many the station has. */
  readonly count: number;
  /** The shelf they are kept on ("B2"), when known. */
  readonly shelf: string | null;
}

/** One step as the screen lists it, and as the guided task takes it (when `done`). */
export interface GuideStep {
  readonly id: string;
  /** `adjust`: a setting the procedure asks for before the run (a knob, a switch). */
  readonly kind: 'take' | 'place' | 'setup' | 'adjust' | 'run' | 'results' | 'procedure';
  readonly instruction: string;
  /** The guide card's key chip and "Why?" line, when its text is written for the card. */
  readonly key?: GuideKey | undefined;
  readonly why?: string | undefined;
  readonly vi?:
    { readonly instruction?: string | undefined; readonly why?: string | undefined } | undefined;
  /** When it is done; null: no event of the task system tells it (a procedure milestone). */
  readonly done: TaskStep['done'] | null;
  /**
   * May be skipped ("Optional — can be skipped"): an optional extra piece or a step waiting on one,
   * a setting (the value set works too). The guide moves on when a later required step is done.
   */
  readonly optional?: boolean | undefined;
  /**
   * Where the guide leads, what it outlines: placement ids of the station's room, or
   * `<room>/<placement>` in another room of its lab (a cabinet in the hall), as task steps name them.
   */
  readonly objects: readonly string[];
}

export interface ExperimentGuide {
  readonly definition: ExperimentDefinition;
  readonly room: RoomDefinition;
  readonly station: Placement;
  /** Its station's entity id, `<room>/<placement>`. */
  readonly stationId: string;
  /** Assembled by hand from its pieces (a workspace with setup steps and pieces bound to it). */
  readonly byHand: boolean;
  readonly equipment: readonly GuideEquipment[];
  readonly steps: readonly GuideStep[];
}

/**
 * Phase N11: an open store (a station's parts shelf) this near (m) to its station stands beside its
 * bench: its pieces are taken "from shelf X beside this bench", never walked to across the room.
 */
export const BESIDE_M = 3;

/** The guided task's id for an experiment. */
export const guideTaskId = (experimentId: string) => `guide.${experimentId}`;

/** The texts a guide is written in: English and Vietnamese (a task carries both). */
export interface GuideTexts {
  readonly en: Texts;
  readonly vi: Texts;
}

/** The station placement of an experiment among a scene's rooms (its apparatus), if any. */
export function stationOf(
  rooms: readonly RoomDefinition[],
  experimentId: string,
): { room: RoomDefinition; placement: Placement } | null {
  for (const room of rooms) {
    const placement = room.placements.find((p) => p.params.experimentId === experimentId);
    if (placement) return { room, placement };
  }
  return null;
}

/** Text in both languages from one `.ui` call written for each (the same key and English). */
type Phrase = (t: Texts) => string;

/**
 * The guide of an experiment at its station (`station` a placement of `room`). Its pieces' cabinets
 * are looked for in `labRooms`, the rooms of its lab (the world scene `room` is in): a cabinet in
 * another room is named `<room>/<placement>`, so the guide leads there too.
 *
 * Step ordering for by-hand experiments: take -> place (into each piece's fixed bench/station
 * staging slot) -> assemble/adjust/check -> measure (run) -> record/repeat/tidy (results).
 */
export function guideFor(
  definition: ExperimentDefinition,
  room: RoomDefinition,
  station: Placement,
  itemOf: (id: string) => ItemDefinition | undefined,
  texts: GuideTexts,
  labRooms: readonly RoomDefinition[] = [room],
): ExperimentGuide {
  const bound = room.placements.filter((p) => p.params.station === station.id);
  const workspace = definition.workspace;
  const pieceOf = (id: string) => bound.filter((p) => p.params.piece === id);
  const byHand =
    workspace !== undefined &&
    workspace.setup.length > 0 &&
    workspace.pieces.some((piece) => pieceOf(piece.id).length > 0);
  // Each cabinet letter's placement, as a task step names it (`taskObjectEntity`), and its item
  // (a cabinet, or a rack or deep shelves: Phase N7).
  const cabinets = new Map<string, string>();
  const stores = new Map<string, string>();
  // Phase N11: the open stores standing beside the station (a station's own parts shelf at its
  // bench's end), by letter: their pieces are taken "from shelf X beside this bench".
  const beside = new Set<string>();
  const allRooms = labRooms.some((l) => l.id === room.id) ? labRooms : [room, ...labRooms];
  for (const r of allRooms) {
    for (const p of r.placements) {
      const letter = p.params[CABINET_PARAM];
      if (typeof letter === 'string' && !cabinets.has(letter)) {
        cabinets.set(letter, r.id === room.id ? p.id : `${r.id}/${p.id}`);
        stores.set(letter, p.item);
        const store = itemOf(p.item);
        const near =
          Math.hypot(p.position[0] - station.position[0], p.position[2] - station.position[2]) <=
          BESIDE_M;
        if (r.id === room.id && near && store && storeKind(store) !== 'cabinet') beside.add(letter);
      }
    }
  }
  const both = (phrase: Phrase) => ({
    instruction: phrase(texts.en),
    vi: { instruction: phrase(texts.vi) },
  });
  /**
   * A text written for the guide card (docs/guide-style.md: it names its `key`): its short
   * action as it is, its key chip and "Why?" — never the long generic sentence around it.
   */
  const carded = (source: {
    readonly instruction?: string;
    readonly text?: string;
    readonly key?: GuideKey | undefined;
    readonly why?: string | undefined;
    readonly vi?: object | undefined;
  }) => {
    const field = source.instruction !== undefined ? 'instruction' : 'text';
    const own = source as Record<string, string>;
    const why = source.why !== undefined;
    return {
      instruction: texts.en.of(own, field),
      ...(source.key ? { key: source.key } : {}),
      ...(why ? { why: texts.en.of(own, 'why') } : {}),
      vi: {
        instruction: texts.vi.of(own, field),
        ...(why ? { why: texts.vi.of(own, 'why') } : {}),
      },
    };
  };

  const baseItem = itemOf(station.item);
  const basePiece = workspace?.pieces.find((p) => p.id === station.params.piece) ?? null;
  // Base name: prefer the in-game item displayName so every guide matches items.json consistently.
  const baseName = (t: Texts) =>
    baseItem ? t.of(baseItem, 'displayName') : basePiece ? t.of(basePiece, 'label') : station.item;

  // Count how many distinct workspace pieces share each item id so unique items use their exact
  // items.json displayName while duplicated roles (e.g. gate-a / gate-b) keep their piece label.
  const itemCounts = new Map<string, number>();
  const singleItemOf = new Map<string, ItemDefinition>();
  if (workspace) {
    for (const piece of workspace.pieces) {
      const placements = pieceOf(piece.id);
      const firstPlacement = placements[0];
      if (!firstPlacement) continue;
      const uniqueItems = new Set(placements.map((p) => p.item));
      if (uniqueItems.size === 1) {
        const only = itemOf(firstPlacement.item);
        if (only) {
          singleItemOf.set(piece.id, only);
          itemCounts.set(only.id, (itemCounts.get(only.id) ?? 0) + 1);
        }
      }
    }
  }
  const pieceLabel = (pieceId: string, t: Texts): string => {
    const piece = workspace?.pieces.find((p) => p.id === pieceId);
    if (pieceId === station.params.piece) return baseName(t);
    const single = singleItemOf.get(pieceId);
    if (single && (itemCounts.get(single.id) ?? 0) === 1) return t.of(single, 'displayName');
    return piece ? t.of(piece, 'label') : pieceId;
  };

  const equipment: GuideEquipment[] = [];
  const steps: GuideStep[] = [];
  // The placements a piece is (the apparatus' own piece: the station itself), what a step outlines.
  const placementsOf = (piece: string): string[] => {
    const ids = piece === station.params.piece ? [station.id] : pieceOf(piece).map((p) => p.id);
    return ids.length > 0 ? ids : [station.id];
  };
  // The piece the results are read on: its item reads them (E: "Read the results"); the apparatus'
  // own piece only without an assembly view (there E on it is Assemble).
  const showsResults = (piece: string): boolean => {
    if (piece === station.params.piece) {
      return !workspace?.assembly && (baseItem?.interactions.includes('results-display') ?? false);
    }
    return pieceOf(piece).some((p) => itemOf(p.item)?.interactions.includes('results-display'));
  };
  // Optional extras may be skipped (and every step waiting on one) — never what the run or the
  // results need: the guide leads to the results.
  const skip = workspace
    ? skippableSteps(workspace.setup, neededPieces(definition, showsResults))
    : new Set<string>();
  const optional = (yes: boolean) => (yes ? { optional: true } : {});
  // The experiment's own lines (`guideNotes`), in the order written: ticked by what they name.
  const notes = (phase: 'setup' | 'run' | 'results') => {
    for (const note of definition.guideNotes.filter((n) => n.phase === phase)) {
      steps.push({
        id: `note.${note.id}`,
        kind: phase,
        ...carded(note),
        done:
          note.setup !== undefined
            ? { kind: 'setup', station: station.id, step: note.setup }
            : note.milestone !== undefined
              ? { kind: 'state', key: `milestone.${note.milestone}`, value: true }
              : null,
        ...optional(note.setup !== undefined && skip.has(note.setup)),
        objects: [station.id],
      });
    }
  };
  if (byHand) {
    // Determine whether this station stands on a bench or on the floor, and compute its fixed
    // bench/station-relative staging layout so every `place.<piece>` step names the exact slot.
    const benchSupport = benchSupportOf(room, station, baseItem, itemOf);
    const layoutInputs: { piece: string; size: Readonly<Vec3> }[] = [];
    for (const piece of workspace.pieces) {
      if (piece.id === station.params.piece) continue;
      const placements = pieceOf(piece.id);
      const stocked = placements.filter((p) => typeof p.params[SHELF_PARAM] === 'string');
      const firstItem = placements[0] ? itemOf(placements[0].item) : undefined;
      if (stocked.length > 0 && firstItem) {
        layoutInputs.push({ piece: piece.id, size: firstItem.visual.size });
      }
    }
    const baseSize: Readonly<Vec3> = baseItem?.visual.size ?? [0.4, 0.2, 0.4];
    const stagingSlots = new Map<string, StagingSlot>();
    for (const slot of computeStagingLayout(baseSize, layoutInputs, benchSupport)) {
      stagingSlots.set(slot.piece, slot);
    }

    // Phase N7: a portable base is taken from its store first, then set at a free place on a bench.
    const baseShelf = station.params[SHELF_PARAM];
    if (typeof baseShelf === 'string' && baseItem?.portable) {
      const letter = parseShelf(baseShelf)?.cabinet ?? '';
      const store = itemOf(stores.get(letter) ?? '');
      const storeAt = cabinets.get(letter);
      const isCabinet = store ? storeKind(store) === 'cabinet' : false;
      equipment.push({ piece: basePiece, item: baseItem, count: 1, shelf: baseShelf });
      steps.push({
        id: 'take.base',
        kind: 'take',
        ...both((t) =>
          isCabinet
            ? t.ui(
                'guide.takeBaseCabinet',
                'Walk to {store} {cabinet}, open the cabinet doors (E), then aim at {piece} on shelf {shelf} and press E to pick it up.',
                {
                  store: store ? t.of(store, 'displayName') : letter,
                  cabinet: letter,
                  piece: baseName(t),
                  shelf: baseShelf,
                },
              )
            : t.ui(
                'guide.takeBase',
                'Walk to {store}, shelf {shelf}, aim at the glowing {piece} and press E to pick it up (you should now hold it in your hands).',
                {
                  piece: baseName(t),
                  store: store ? t.of(store, 'displayName') : letter,
                  shelf: baseShelf,
                },
              ),
        ),
        key: 'interact',
        done: { kind: 'state', key: OUT_KEY, value: true },
        objects: [...(storeAt ? [storeAt] : []), station.id],
      });
      steps.push({
        id: 'place.base',
        kind: 'place',
        ...both((t) =>
          t.ui(
            'guide.placeBase',
            'Carry {piece} to a free lab bench, aim at the glowing outline in the middle of the bench top and press E to set it down: it snaps squarely with its front facing you (scroll the mouse wheel ±15° to turn if needed).',
            { piece: baseName(t) },
          ),
        ),
        key: 'interact',
        done: { kind: 'state', key: AT_WORK_KEY, value: true },
        objects: [station.id, ...freeBenches(room, itemOf)],
      });
    }

    // Take each stocked piece and place it into its exact fixed staging slot (interleaved so the
    // student never carries two pieces at once and always lays them out neatly in the same spots).
    for (const piece of workspace.pieces) {
      const placements = pieceOf(piece.id);
      const first = placements[0];
      if (!first) continue;
      const shelfParam = placements.map((p) => p.params[SHELF_PARAM]).find((s) => s !== undefined);
      const shelf = typeof shelfParam === 'string' ? shelfParam : null;
      equipment.push({ piece, item: itemOf(first.item) ?? null, count: placements.length, shelf });
      const stocked = placements.filter((p) => typeof p.params[SHELF_PARAM] === 'string');
      if (!shelf || stocked.length === 0) continue;
      const letter = parseShelf(shelf)?.cabinet ?? '';
      const cabinet = cabinets.get(letter);
      const store = itemOf(stores.get(letter) ?? '');
      const isCabinet = store ? storeKind(store) === 'cabinet' : true;
      const own = new Set(stocked);
      const extra = optionalPiece(workspace.setup, skip, piece.id);
      const alike: string[] = [];
      for (const r of allRooms) {
        for (const p of r.placements) {
          if (own.has(p) || p.item !== first.item || p.params[SHELF_PARAM] !== shelf) continue;
          alike.push(r.id === room.id ? p.id : `${r.id}/${p.id}`);
        }
      }
      steps.push({
        id: `take.${piece.id}`,
        kind: 'take',
        ...both((t) =>
          beside.has(letter)
            ? t.ui('guide.takeBeside', 'Take {piece} from shelf {shelf} beside this bench (E).', {
                piece: pieceLabel(piece.id, t),
                shelf,
              })
            : isCabinet
              ? t.ui(
                  'guide.take',
                  'Go to {store} {cabinet} (shelf {shelf}), press E to open the cabinet doors, then aim at the glowing {piece} and press E to take it.',
                  {
                    store: store ? t.of(store, 'displayName') : letter,
                    cabinet: letter,
                    shelf,
                    piece: pieceLabel(piece.id, t),
                  },
                )
              : t.ui(
                  'guide.takeShelf',
                  'Go to {store}, shelf {shelf}, aim at the glowing {piece} and press E to take it into your hands.',
                  {
                    store: store ? t.of(store, 'displayName') : letter,
                    shelf,
                    piece: pieceLabel(piece.id, t),
                  },
                ),
        ),
        key: 'interact',
        done: { kind: 'state', key: OUT_KEY, value: true },
        ...optional(extra),
        objects: [...(cabinet ? [cabinet] : []), ...stocked.map((p) => p.id), ...alike],
      });

      const slot = stagingSlots.get(piece.id);
      if (slot && piece.id !== station.params.piece) {
        steps.push({
          id: `place.${piece.id}`,
          kind: 'place',
          ...both((t) =>
            t.ui(
              'guide.placePiece',
              'Carry {piece} to {base}, aim at the glowing slot outline {where}, and press E to set it down: it snaps neatly into its slot facing you (or fit it directly on {base}).',
              {
                piece: pieceLabel(piece.id, t),
                base: baseName(t),
                where: describeSlot(slot, benchSupport.surface, baseName(t), t),
              },
            ),
          ),
          key: 'interact',
          done: { kind: 'state', key: STAGED_KEY, value: true },
          ...optional(extra),
          objects: [...stocked.map((p) => p.id), ...alike],
        });
      }
    }

    // Assemble, adjust and check steps: enrich each workspace setup step with concrete controls,
    // orientation/finishing steps and adjustment standards so a beginner can execute every action.
    for (const step of workspace.setup) {
      if (step.phase === 'after-run') continue;
      const objects = bound
        .filter((p) => p.params.piece === step.place || p.params.material === step.place)
        .concat(bound.filter((p) => p.params.piece === step.onto))
        .map((p) => p.id);
      steps.push({
        id: `setup.${step.id}`,
        kind: 'setup',
        ...(step.key !== undefined
          ? carded(step)
          : both((t) => formatSetupStep(step, baseName(t), pieceLabel(step.place, t), t))),
        done: { kind: 'setup', station: station.id, step: step.id },
        ...optional(skip.has(step.id)),
        objects: objects.length > 0 ? [...new Set(objects)] : [station.id],
      });
    }

    notes('setup');
    // The settings the procedure asks for (a knob's P, t, I, f…), on the piece that owns each:
    // optional — the value set works too, and starting the run passes them.
    for (const setting of guideSettings(definition)) {
      const { parameter, step } = setting;
      steps.push({
        // A step id is lowercase words: "secondCharge" → "adjust.second-charge".
        id: `adjust.${parameter.id
          .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')}`,
        kind: 'adjust',
        ...(step.key !== undefined
          ? carded(step)
          : both((t) =>
              t.ui(
                'guide.setting',
                'Set {name} on {piece}: one of {choices} (now {value}). Aim at it; the prompt shows the key.',
                {
                  name: settingName(parameter, t),
                  piece: pieceLabel(setting.piece, t),
                  choices: settingChoices(parameter, t),
                  value: settingValue(parameter, parameter.default, t),
                },
              ),
            )),
        done: {
          kind: 'milestone',
          station: station.id,
          milestone: settingMilestone(parameter.id),
        },
        optional: true,
        objects: placementsOf(setting.piece),
      });
    }
    // Measure (run): tailored from the experiment's real run mechanism (trigger / release / power /
    // circuit / drive), never a generic one-liner; outlined on the piece that starts it.
    // A procedure written for the card says its own short run step instead.
    const runStep = definition.procedure.find((s) => s.done.kind === 'completed' && s.key);
    const runPiece = runPieceOf(definition);
    steps.push({
      id: 'run',
      kind: 'run',
      ...(runStep
        ? carded(runStep)
        : both((t) => formatRunStep(definition, baseName(t), pieceLabel, t))),
      done: { kind: 'completed', station: station.id },
      objects: runPiece ? placementsOf(runPiece.piece) : [station.id],
    });
    notes('run');
  } else {
    for (const id of definition.requiredEquipment) {
      equipment.push({ piece: null, item: itemOf(id) ?? null, count: 1, shelf: null });
    }
    for (const step of definition.procedure) {
      steps.push({
        id: `procedure.${step.id}`,
        kind: 'procedure',
        ...(step.key !== undefined ? carded(step) : { instruction: step.instruction, vi: step.vi }),
        done: null,
        objects: [station.id],
      });
    }
  }

  if (definition.procedure.some((s) => s.done.kind === 'viewed')) {
    const readStep = definition.procedure.find((s) => s.done.kind === 'viewed' && s.key);
    // A run started by a piece (the physics benches): the piece that shows the results (E on it:
    // "Read the results"), never a quantity's name; none: the Lab tablet, whose Runs tab counts as
    // reading them too. A pour run (the wet labs) names its instrument as before.
    const way = runPieceOf(definition)?.way;
    const byPiece = byHand && way !== undefined && way !== 'drive';
    const shown = byPiece ? resultsPieceOf(definition, showsResults) : null;
    const inst = definition.instruments[0];
    steps.push({
      id: 'results',
      kind: 'results',
      ...(readStep
        ? carded(readStep)
        : both((t) =>
            byHand
              ? shown || !byPiece
                ? t.ui(
                    'guide.results',
                    'Aim at {instrument} (or open the Lab tablet) and press E to read the results at eye level. Record the measured values with their uncertainty (resolution d) and compare with theory; repeat with another setting to confirm the law, then detach and return all pieces to their shelves (E) when done.',
                    {
                      instrument: shown
                        ? pieceLabel(shown.piece, t)
                        : inst
                          ? t.of(inst, 'name')
                          : baseName(t),
                    },
                  )
                : t.ui(
                    'guide.resultsTablet',
                    'Take a Lab tablet from its dock, press E near {base}, connect it and open Runs to read the results. Record the measured values with their uncertainty (resolution d) and compare with theory.',
                    { base: baseName(t) },
                  )
              : t.ui(
                  'guide.resultsDesk',
                  'Aim at {station} (or its results monitor) and press E to read the results. Record the measured values and compare them with theory, repeat with another parameter to verify the trend, and reset the station neatly when finished.',
                  { station: baseName(t) },
                ),
          )),
      done: { kind: 'viewed', station: station.id },
      objects: shown ? placementsOf(shown.piece) : [station.id],
    });
  }
  notes('results');
  return {
    definition,
    room,
    station,
    stationId: `${room.id}/${station.id}`,
    byHand,
    equipment,
    steps,
  };
}

/** Determines the bench or floor support geometry for `station` in `room` (pure, from placements). */
function benchSupportOf(
  room: RoomDefinition,
  station: Placement,
  baseItem: ItemDefinition | undefined,
  itemOf: (id: string) => ItemDefinition | undefined,
):
  | {
      readonly surface: 'bench';
      readonly width: number;
      readonly depth: number;
      readonly baseOffset?: readonly [number, number];
    }
  | { readonly surface: 'floor' } {
  if (baseItem?.portable) {
    return { surface: 'bench', width: DEFAULT_BENCH_SIZE[0], depth: DEFAULT_BENCH_SIZE[1] };
  }
  // Fixed station: check whether it stands on a bench top (e.g. atwood-machine on atwood-bench).
  const [sx, sy, sz] = station.position;
  for (const p of room.placements) {
    if (p.id === station.id) continue;
    const item = itemOf(p.item);
    if (!item?.workPositions) continue;
    const top = p.position[1] + item.visual.size[1];
    if (Math.abs(top - sy) > 0.05) continue;
    const c = Math.cos(p.rotationY);
    const s = Math.sin(p.rotationY);
    const dx = sx - p.position[0];
    const dz = sz - p.position[2];
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) <= item.visual.size[0] / 2 && Math.abs(lz) <= item.visual.size[2] / 2) {
      return {
        surface: 'bench',
        width: item.visual.size[0],
        depth: item.visual.size[2],
        baseOffset: Math.hypot(lx, lz) <= 0.05 ? [0, 0] : [lx, lz],
      };
    }
  }
  return { surface: 'floor' };
}

/** Human-readable slot description in the current language (bench or floor, side, order, facing). */
function describeSlot(
  slot: StagingSlot,
  surface: 'bench' | 'floor',
  base: string,
  t: Texts,
): string {
  const args = { base, n: slot.indexInZone, total: slot.countInZone };
  if (surface === 'bench') {
    switch (slot.zone) {
      case 'front':
        return t.ui(
          'guide.slot.bench.front',
          'on the front of the bench in front of {base} (slot {n}/{total} from left, front facing you)',
          args,
        );
      case 'left':
        return t.ui(
          'guide.slot.bench.left',
          'on the left side of the bench beside {base} (slot {n}/{total} from front, front facing you)',
          args,
        );
      case 'right':
        return t.ui(
          'guide.slot.bench.right',
          'on the right side of the bench beside {base} (slot {n}/{total} from front, front facing you)',
          args,
        );
      case 'back':
        return t.ui(
          'guide.slot.bench.back',
          'along the back of the bench behind {base} (slot {n}/{total} from left, front facing you)',
          args,
        );
    }
  }
  switch (slot.zone) {
    case 'front':
      return t.ui(
        'guide.slot.floor.front',
        'in front of {base} (slot {n}/{total} from left, front facing you)',
        args,
      );
    case 'left':
      return t.ui(
        'guide.slot.floor.left',
        'on the left beside {base} (slot {n}/{total} from front, front facing you)',
        args,
      );
    case 'right':
      return t.ui(
        'guide.slot.floor.right',
        'on the right beside {base} (slot {n}/{total} from front, front facing you)',
        args,
      );
    case 'back':
      return t.ui(
        'guide.slot.floor.back',
        'behind {base} (slot {n}/{total} from left, front facing you)',
        args,
      );
  }
}

/** Enriches a workspace setup step with concrete beginner keys, orientation, finishing and standards. */
function formatSetupStep(step: SetupStep, base: string, piece: string, t: Texts): string {
  const detail = t.of(step, 'instruction');
  const by = step.by;
  if (by !== undefined && MOUNTING.includes(by)) {
    const needsOrient = step.fit !== undefined && step.fit.orient !== 'any';
    const mounted = needsOrient
      ? t.ui(
          'guide.setup.mountOrient',
          '{detail} Press E on {base} to open the Assembly view, drag {piece} onto its glowing socket and scroll the mouse wheel (±15°) until it aligns with the socket (or hold {piece}, turn with the wheel and press E).',
          { detail, base, piece },
        )
      : t.ui(
          'guide.setup.mount',
          '{detail} Press E on {base} to open the Assembly view and drag {piece} from the tray onto the glowing socket (or hold {piece} and press E on the socket). You should see {piece} seated cleanly in place.',
          { detail, base, piece },
        );
    const finish = step.fit?.finish ?? [];
    if (finish.length === 0) return mounted;
    const labels = finish.map((f) => t.of(f, 'label')).join('; ');
    return t.ui(
      'guide.setup.mountFinish',
      '{baseStep} Then finish by aiming at {piece} and pressing E in order: {finish}.',
      { baseStep: mounted, piece, finish: labels },
    );
  }
  if (by === 'slide') {
    return t.ui(
      'guide.setup.slide',
      '{detail} Aim at {piece}, hold the left mouse button and drag along the scale (hold Shift for fine adjustment) while reading at eye level until the index matches your target value.',
      { detail, piece },
    );
  }
  if (by === 'adjust') {
    const standard = step.adjust?.standard ? t.of(step.adjust, 'standard') : '';
    if (step.adjust?.of === 'slide' && standard) {
      return t.ui(
        'guide.setup.adjustSlide',
        '{detail} Aim at {piece}, hold the left mouse button and drag (hold Shift for fine adjustment), checking at eye level. Standard: {standard}.',
        { detail, piece, standard },
      );
    }
    if (step.adjust?.of === 'turn' && standard) {
      return t.ui(
        'guide.setup.adjustTurn',
        '{detail} Aim at {piece} and press E or G to turn until it meets the standard (check at eye level). Standard: {standard}.',
        { detail, piece, standard },
      );
    }
    if (standard) {
      return t.ui('guide.setup.adjustGeneric', '{detail} Check before running: {standard}.', {
        detail,
        standard,
      });
    }
  }
  if (by !== undefined && WIRING.includes(by)) {
    return by === 'switch'
      ? t.ui(
          'guide.setup.switch',
          '{detail} Plug {piece} into the loop with E and leave the switch open until you finish checking the circuit.',
          { detail, piece },
        )
      : t.ui(
          'guide.setup.connect',
          '{detail} Hold {piece} (or drag it in Assembly view) and press E on the board holes; double-check polarity (+ red toward +) and firm connections.',
          { detail, piece },
        );
  }
  return detail;
}

/** Concrete beginner run step derived from the experiment's real run mechanism. */
function formatRunStep(
  definition: ExperimentDefinition,
  base: string,
  pieceLabel: (id: string, t: Texts) => string,
  t: Texts,
): string {
  const w = definition.workspace;
  if (w?.trigger) {
    return t.ui(
      'guide.runTrigger',
      'Check that all pieces are aligned and leads are plugged in, then aim at {piece} and press E to start the run. Watch the motion and live readings steadily until the run finishes.',
      { piece: pieceLabel(w.trigger.place, t) },
    );
  }
  if (w?.release) {
    const piece = pieceLabel(w.release.place, t);
    if (w.release.parameter !== undefined) {
      return t.ui(
        'guide.runReleaseParam',
        'Check your zero and alignment, then aim at {piece}, hold the left mouse button to draw it to your chosen mark (read at eye level), and release to start the run. Wait until the measurement completes.',
        { piece },
      );
    }
    if (w.release.variable !== undefined) {
      // Only a rig with light gates has gates to watch it pass through.
      if (w.pieces.some((p) => p.kind.includes('gate'))) {
        return t.ui(
          'guide.runReleaseSlideGates',
          'Check the alignment and connections, then aim at {piece}, hold the left mouse button to draw it back to the start, and release to launch the run. Watch it pass through the gates until the run finishes.',
          { piece },
        );
      }
      return t.ui(
        'guide.runReleaseSlide',
        'Check the alignment and connections, then aim at {piece}, hold the left mouse button to draw it back to the start, and release to launch the run. Watch it until the run finishes.',
        { piece },
      );
    }
    return t.ui(
      'guide.runReleasePlain',
      'Check the balance and alignment, then aim at {piece} and press E to release it and start the run. Observe calmly until the run settles and completes.',
      { piece },
    );
  }
  if (w?.power) {
    return t.ui(
      'guide.runPower',
      'Check all connections and zero readings first, then aim at the switch on {piece} (the prompt says “Switch on”) and press E to start the run; aimed at its body, E takes it off. Watch the readings at eye level until the run completes.',
      { piece: pieceLabel(w.power.place, t) },
    );
  }
  if (w?.circuit) {
    const sw = w.setup.find((s) => s.by === 'switch');
    return t.ui(
      'guide.runCircuit',
      'Verify polarity (+ to +), meter zeros and connections, then aim at {piece} on the circuit board and press E to close the switch and start the run. Watch the readings stabilize until the run completes.',
      { piece: sw ? pieceLabel(sw.place, t) : base },
    );
  }
  if (w?.drive) {
    return t.ui(
      'guide.runDrive',
      'Hold {place} over {onto} and hold R (or press E) to add steadily while watching the level and colour at eye level until the run finishes.',
      { place: pieceLabel(w.drive.place, t), onto: pieceLabel(w.drive.onto, t) },
    );
  }
  return t.ui(
    'guide.run',
    'Check your setup on {base}, start the run, and watch the measurements steadily at eye level until the run finishes.',
    { base },
  );
}

/**
 * The benches of a room with a work position no apparatus stands at in the data (Phase N7): an
 * apparatus placement (one naming an experiment, not kept on a shelf) within WORK_SNAP_M of a
 * position takes it. Placement ids, in content order: what the guide outlines to set a base at.
 */
export function freeBenches(
  room: RoomDefinition,
  itemOf: (id: string) => ItemDefinition | undefined,
): string[] {
  const standing = room.placements.filter(
    (p) => typeof p.params.experimentId === 'string' && p.params[SHELF_PARAM] === undefined,
  );
  const free: string[] = [];
  for (const bench of room.placements) {
    const positions = itemOf(bench.item)?.workPositions;
    if (!positions) continue;
    const c = Math.cos(bench.rotationY);
    const s = Math.sin(bench.rotationY);
    const [bx, , bz] = bench.position;
    const open = positions.some(({ at: [x, z] }) => {
      const px = bx + x * c + z * s;
      const pz = bz - x * s + z * c;
      return !standing.some(
        (p) => Math.hypot(p.position[0] - px, p.position[2] - pz) <= WORK_SNAP_M,
      );
    });
    if (open) free.push(bench.id);
  }
  return free;
}

/**
 * The guided task of a guide (TaskSystem, docs/phase-a-guided-tasks-contract.md): by hand, its
 * steps as they are; at a desk, the way to the station and its run there (the station's own
 * steps are on its HUD), then its results. Not listed in the room's tasks: the screen starts it.
 */
export function guideTask(guide: ExperimentGuide, texts: GuideTexts): TaskDefinition {
  const { definition, room, station } = guide;
  const name = (t: Texts) => t.of(definition, 'name');
  const stationLabel = (t: Texts) =>
    guide.equipment[0]?.item
      ? t.of(guide.equipment[0].item, 'displayName')
      : t.of(definition, 'name');
  const tasked = guide.steps.filter(
    (s): s is GuideStep & { done: TaskStep['done'] } => s.done !== null,
  );
  const desk: TaskStep[] = guide.byHand
    ? []
    : [
        {
          id: 'desk',
          instruction: texts.en.ui(
            'guide.desk',
            'Go to {station} in {room} and press E to work at it. Follow its checklist in order: check starting values and zero readings, adjust the parameter carefully, start the run and observe steadily until it completes.',
            { station: stationLabel(texts.en), room: texts.en.of(room, 'displayName') },
          ),
          vi: {
            instruction: texts.vi.ui(
              'guide.desk',
              'Go to {station} in {room} and press E to work at it. Follow its checklist in order: check starting values and zero readings, adjust the parameter carefully, start the run and observe steadily until it completes.',
              { station: stationLabel(texts.vi), room: texts.vi.of(room, 'displayName') },
            ),
          },
          objects: [station.id],
          done: { kind: 'completed', station: station.id },
        },
      ];
  const steps: TaskStep[] = [
    ...desk,
    ...tasked.map((s) => ({
      id: s.id,
      instruction: s.instruction,
      ...(s.key ? { key: s.key } : {}),
      ...(s.why ? { why: s.why } : {}),
      ...(s.vi?.instruction
        ? {
            vi: {
              instruction: s.vi.instruction,
              ...(s.vi.why ? { why: s.vi.why } : {}),
            },
          }
        : {}),
      objects: [...s.objects],
      done: s.done,
      ...(s.optional ? { optional: true } : {}),
    })),
  ];
  return {
    id: guideTaskId(definition.id),
    room: room.id,
    title: texts.en.ui('guide.title', 'Guide: {name}', { name: name(texts.en) }),
    description: texts.en.ui(
      'guide.description',
      'Step-by-step beginner guide: take, place in fixed slots, assemble, check, measure and record.',
    ),
    vi: {
      title: texts.vi.ui('guide.title', 'Guide: {name}', { name: name(texts.vi) }),
      description: texts.vi.ui(
        'guide.description',
        'Step-by-step beginner guide: take, place in fixed slots, assemble, check, measure and record.',
      ),
    },
    steps,
    listed: false,
  };
}

// ---- The live guide (the tablet, Phase N2): from the station's view, not from the data ------

/**
 * One line of a station's live guide (the tablet's Guide tab), ticked from the station's real
 * state: what the wall screen lists, as the station has it now.
 */
export interface GuideLine {
  /** `setup`: an assembly step done by hand (the definition's `workspace.setup`, those that apply);
   * `procedure`: a step of its procedure (its checklist). */
  readonly kind: 'setup' | 'procedure';
  readonly text: string;
  readonly done: boolean;
}

/**
 * The live guide of a station (the tablet's Guide tab): its setup steps that apply now, then its
 * procedure, each ticked from the station's view — never typed in per experiment. Done unguided,
 * a step is ticked all the same (D7).
 */
export function guideSteps(
  view: Pick<StationView, 'setup' | 'checklist'>,
  texts: Texts,
): GuideLine[] {
  return [
    ...view.setup.map((s) => ({
      kind: 'setup' as const,
      text: texts.of(s.step, 'instruction'),
      done: s.done,
    })),
    ...view.checklist.map((c) => ({
      kind: 'procedure' as const,
      text: c.instruction,
      done: c.done,
    })),
  ];
}

/** The first step not yet done (its index), or the count when all are done. */
export function nextStep(steps: readonly GuideLine[]): number {
  const i = steps.findIndex((s) => !s.done);
  return i < 0 ? steps.length : i;
}
