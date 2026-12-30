import { decimal, type Texts } from '../../core/i18n';
import {
  MOUNTING,
  WIRING,
  type ExperimentDefinition,
  type ExperimentParameter,
  type GuideKey,
  type SetupStep,
} from '../../simulation/experiment';

/**
 * The beginner's "what to do now" card (docs/guide-style.md), one for the whole game: where it is
 * in the steps ("Step 3/7"), one short action, the key or gesture to use, an optional one-line
 * "Why?", what to highlight on the apparatus — and, when a step is done, a ✓ before the next one.
 * Pure: the assembly view, the HUD at the bench and the task panel draw it; it changes nothing.
 *
 * Steps written for the card (`key` set, a short `instruction`, a `why`) are shown as written;
 * the others fall back to their own instruction and a key inferred from how they are done, so
 * every experiment shows a card before its texts are rewritten.
 */
export interface GuideCard {
  /** Which step this is (1-based) of how many; `total` 0: no count to show. */
  readonly n: number;
  readonly total: number;
  /** The one action to do now, in the current language. */
  readonly action: string;
  /** The key or gesture chip, or null (nothing to press). */
  readonly key: GuideKey | null;
  /** "Why?", one line, or null. */
  readonly why: string | null;
  /** A short word before the action, always shown (leave the view first), or null. */
  readonly note: string | null;
  /** What the action is about, highlighted: a piece's entity, and/or a socket "<holder>/<mount>". */
  readonly entityId: string | null;
  readonly socket: string | null;
  /** The setup or procedure step it does (for the ✓ when it is done), or null. */
  readonly step: string | null;
  /** What identifies this card: a new id is a new action. */
  readonly id: string;
  /** Where its action comes from: the apparatus' next action, a procedure step, or all done. */
  readonly kind: NextLike['kind'] | 'procedure' | 'done';
  /** Everything is done (the card says what comes after). */
  readonly done: boolean;
}

/**
 * The next action at an apparatus (`AssemblySystem.next`, then `afterAssembly`), as the card needs
 * it. After the assembly: a `setting` to choose, the `run` to start, the run `running`, the
 * `results` to read, an experiment's own `note` — each with its own key chip, "Why?" and note.
 */
export interface NextLike {
  readonly kind:
    | 'place-base'
    | 'fetch'
    | 'open'
    | 'fit'
    | 'finish'
    | 'step'
    | 'setting'
    | 'run'
    | 'running'
    | 'results'
    | 'note';
  readonly text: string;
  readonly entityId: string | null;
  readonly socket: string | null;
  readonly step: string | null;
  /** After the assembly: the key chip (null: nothing to press), the "Why?", a note first. */
  readonly key?: GuideKey | null | undefined;
  readonly why?: string | null | undefined;
  readonly note?: string | null | undefined;
}

/** The kinds of the actions after the assembly, in their order. */
export const AFTER_ASSEMBLY: readonly NextLike['kind'][] = [
  'setting',
  'run',
  'running',
  'results',
  'note',
];

/** A setup step and whether it is done (a station view's `setup`). */
export interface StepDone {
  readonly step: SetupStep;
  readonly done: boolean;
}

/** Written for the card: it names its key (the pilots' texts, docs/guide-style.md). */
const carded = (source: { readonly key?: GuideKey | undefined }): boolean =>
  source.key !== undefined;

/** The key chip of a setup step: its own, else from how it is done. */
export function keyOfStep(step: SetupStep, inView = true): GuideKey {
  if (step.key) return step.key;
  const by = step.by;
  if (by !== undefined && MOUNTING.includes(by)) return inView ? 'drag' : 'interact';
  if (by !== undefined && WIRING.includes(by)) return 'interact';
  if (by === 'slide') return 'drag';
  if (by === 'adjust') return step.adjust?.of === 'slide' ? 'drag' : 'interact';
  return 'interact';
}

/** The key chip of a procedure step: its own, else from what ticks it. */
export function keyOfProcedure(step: ExperimentDefinition['procedure'][number]): GuideKey | null {
  if (step.key) return step.key;
  switch (step.done.kind) {
    case 'adjusted':
      return null; // a dial, a slide or a knob: the step's own words say which
    case 'setup':
      return null;
    default:
      return 'interact';
  }
}

/** The key chip of the next action at an apparatus (no step to read it from). */
export function keyOfAction(kind: NextLike['kind'], inView: boolean): GuideKey {
  switch (kind) {
    case 'fit':
      return 'drag';
    case 'finish':
      return inView ? 'click' : 'interact';
    default:
      return 'interact';
  }
}

/** A text's "Why?" line in the current language, or null without one. */
export function whyOf(
  source: { readonly why?: string | undefined; readonly vi?: object | undefined },
  texts: Texts,
): string | null {
  if (source.why === undefined) return null;
  const text = texts.of(source as { why: string }, 'why');
  return text === '' ? null : text;
}

/** The workspace piece a setup step's card highlights: its `target`, else the piece it places. */
export const targetPiece = (step: SetupStep): string => step.target ?? step.place;

/**
 * Where the assembly stands, as "Step n of total": the required before-run steps (optional
 * instruments and after-run readings are not counted), n the first not done.
 */
export function assemblyProgress(setup: readonly StepDone[]): { n: number; total: number } {
  const required = setup.filter((s) => s.step.optional !== true && s.step.phase !== 'after-run');
  const done = required.filter((s) => s.done).length;
  const total = required.length;
  return { n: Math.min(total, done + 1), total };
}

/**
 * The card of an apparatus being assembled, from its next action (`AssemblySystem.next`) and its
 * setup. A fit or a hand step written for the card says its own instruction; fetching, bringing,
 * setting the base down and finishing say the generic action, which knows where the piece is.
 * `next` null: all assembled (`doneText`).
 */
export function assemblyCard(
  setup: readonly StepDone[],
  next: NextLike | null,
  texts: Texts,
  inView: boolean,
  doneText: string,
): GuideCard {
  const { n, total } = assemblyProgress(setup);
  if (!next) {
    return {
      n: total,
      total,
      action: doneText,
      key: null,
      why: null,
      note: null,
      entityId: null,
      socket: null,
      step: null,
      id: 'assembled',
      kind: 'done',
      done: true,
    };
  }
  if (AFTER_ASSEMBLY.includes(next.kind)) {
    // After the assembly: the action says itself (setting, run, wait, results, note).
    return {
      n,
      total,
      action: next.text,
      key: next.key ?? null,
      why: next.why ?? null,
      note: next.note ?? null,
      entityId: next.entityId,
      socket: next.socket,
      step: next.step,
      id: `${next.kind}:${next.step ?? ''}:${next.entityId ?? ''}:${next.text}`,
      kind: next.kind,
      done: false,
    };
  }
  const step = next.step ? (setup.find((s) => s.step.id === next.step)?.step ?? null) : null;
  const own = step !== null && (next.kind === 'step' || (next.kind === 'fit' && carded(step)));
  const key = own ? keyOfStep(step, inView) : keyOfAction(next.kind, inView);
  return {
    n,
    total,
    action: own ? texts.of(step, 'instruction') : next.text,
    key,
    why: step && next.kind !== 'fetch' && next.kind !== 'place-base' ? whyOf(step, texts) : null,
    // A piece slid by hand moves with the mouse held in the room, not in the assembly view
    // (there a drag turns the view): said first, so the action can be done.
    note:
      inView && next.kind === 'step' && key === 'drag'
        ? texts.ui(
            'guide.card.leaveToDrag',
            'First leave this view (Esc), then aim at it in the room.',
          )
        : null,
    entityId: next.entityId,
    socket: next.socket,
    step: next.step,
    id: `${next.kind}:${next.step ?? ''}:${next.entityId ?? ''}:${next.text}`,
    kind: next.kind,
    done: false,
  };
}

/**
 * Whether an action after the assembly is what a procedure step not written for the card asks
 * (a setting for `adjusted`, the run for `completed`, the results for `viewed`): the card then
 * says the concrete action — which piece, which key — instead of the step's general words.
 */
function servesStep(step: ExperimentDefinition['procedure'][number], action: NextLike): boolean {
  if (carded(step)) return false;
  switch (step.done.kind) {
    case 'adjusted':
      return action.kind === 'setting';
    case 'completed':
      return action.kind === 'run' || action.kind === 'running';
    case 'viewed':
      return action.kind === 'results';
    default:
      return false;
  }
}

/**
 * The card at an experiment's station (the HUD at the bench): its procedure's step n of total.
 * While that step is the assembly (ticked by a setup step) and the apparatus has a next action,
 * the card says that action; a setting, the run or the results not written for the card say the
 * apparatus' concrete action too (`servesStep`); otherwise the procedure step's own words. `next`
 * index past the end: all done (`doneText`).
 */
export function stationCard(
  definition: ExperimentDefinition,
  next: number,
  setup: readonly StepDone[],
  action: NextLike | null,
  texts: Texts,
  doneText: string,
): GuideCard {
  const total = definition.procedure.length;
  const current = definition.procedure[next];
  if (!current) {
    return {
      n: total,
      total,
      action: doneText,
      key: null,
      why: null,
      note: null,
      entityId: null,
      socket: null,
      step: null,
      id: 'done',
      kind: 'done',
      done: true,
    };
  }
  if (action && (current.done.kind === 'setup' || servesStep(current, action))) {
    const card = assemblyCard(setup, action, texts, false, doneText);
    return { ...card, n: next + 1, total, why: card.why ?? whyOf(current, texts) };
  }
  return {
    n: next + 1,
    total,
    action: texts.of(current, 'instruction'),
    key: keyOfProcedure(current),
    why: whyOf(current, texts),
    note: null,
    entityId: null,
    socket: null,
    step: current.id,
    id: `procedure:${current.id}`,
    kind: 'procedure',
    done: false,
  };
}

/**
 * The ✓ between two cards: `see` each card shown; it returns the card just finished (to show
 * done a moment before the next one) when the action changed because its step is now done — a
 * card that changes for another reason (a piece taken off again) advances without a ✓.
 */
export class CardAdvance {
  private last: GuideCard | null = null;

  /** The card finished just now, or null. `isDone`: whether a step is done now. */
  see(card: GuideCard | null, isDone: (step: string) => boolean): GuideCard | null {
    const last = this.last;
    this.last = card;
    if (!last || !card || last.id === card.id || last.done) return null;
    // After the assembly the actions only go forward (a setting chosen, the run started, ended,
    // its results read): a later one, another of the same kind, or all done.
    const at = AFTER_ASSEMBLY.indexOf(last.kind as NextLike['kind']);
    if (at >= 0) {
      const now = AFTER_ASSEMBLY.indexOf(card.kind as NextLike['kind']);
      return card.done || now > at || (now === at && last.kind !== 'running') ? last : null;
    }
    if (last.step !== null && last.kind !== 'finish') return isDone(last.step) ? last : null;
    // The base set down: anything after it.
    if (last.kind === 'place-base') return card.kind !== 'place-base' ? last : null;
    // A finishing action (a lead plugged): anything after it but a piece to fetch or fit again
    // (it was taken off).
    const back = card.kind === 'fetch' || card.kind === 'fit' || card.kind === 'place-base';
    return last.kind === 'finish' && !back && card.n >= last.n ? last : null;
  }

  /** Forgets the last card (the view closed, another station). */
  reset(): void {
    this.last = null;
  }
}

// ---- After the assembly: settings, run, results (the wall screen's guide and the card) --------

/**
 * What the beginner's guide says after the assembly: the settings to choose, the piece that starts
 * the run and how, and the piece the results are read on — from the definition only, the same for
 * the wall screen's guide (`storage/guide.ts`) and the card at the apparatus
 * (`AssemblySystem.afterAssembly`). Never branches on an experiment id.
 */

/** How a run is started by hand: the workspace's run mechanism. */
export type RunWay = 'trigger' | 'draw' | 'slide' | 'let-go' | 'power' | 'circuit' | 'drive';

/** The piece that starts the run and how (null: no piece starts it). */
export function runPieceOf(
  definition: ExperimentDefinition,
): { readonly piece: string; readonly way: RunWay } | null {
  const w = definition.workspace;
  if (!w) return null;
  if (w.trigger) return { piece: w.trigger.place, way: 'trigger' };
  if (w.release) {
    const way: RunWay =
      w.release.parameter !== undefined
        ? 'draw'
        : w.release.variable !== undefined
          ? 'slide'
          : 'let-go';
    return { piece: w.release.place, way };
  }
  if (w.power) return { piece: w.power.place, way: 'power' };
  if (w.circuit) {
    const sw = w.setup.find((s) => s.by === 'switch');
    return sw ? { piece: sw.place, way: 'circuit' } : null;
  }
  if (w.drive) return { piece: w.drive.place, way: 'drive' };
  return null;
}

/** The key chip of starting a run that way. */
export const keyOfRun = (way: RunWay | null): GuideKey =>
  way === 'draw' || way === 'slide' ? 'drag' : 'interact';

/** The milestone a setting of the guide is ticked by (`StationSystem` marks it). */
export const settingMilestone = (parameter: string) => `adjusted:${parameter}`;

/** A setting the guide asks for before the run. */
export interface GuideSetting {
  readonly parameter: ExperimentParameter;
  readonly step: ExperimentDefinition['procedure'][number];
  /** The workspace piece that owns it (its knob, its switch). */
  readonly piece: string;
}

/**
 * The procedure's steps before its run (its first `completed` step; all of them without one): an
 * `adjusted` step after the run asks for a change between runs (the block turned round, a sail
 * fitted), never a setting of the first run.
 */
export function stepsBeforeRun(
  definition: ExperimentDefinition,
): ExperimentDefinition['procedure'] {
  const run = definition.procedure.findIndex((s) => s.done.kind === 'completed');
  return run < 0 ? definition.procedure : definition.procedure.slice(0, run);
}

/**
 * The settings the guide asks for before the run: the procedure's own `adjusted` steps before its
 * run (`stepsBeforeRun`) that name a parameter a workspace piece owns, in the procedure's order;
 * never a simulated one (the tablet's), one an assembly step sets, or one twice. None where no
 * piece starts the run by hand.
 */
export function guideSettings(definition: ExperimentDefinition): GuideSetting[] {
  const found: GuideSetting[] = [];
  // Only where a piece starts the run by hand (not a pour: the wet labs keep their steps).
  const way = runPieceOf(definition)?.way;
  if (way === undefined || way === 'drive') return found;
  const pieces = definition.workspace?.pieces ?? [];
  const bySetup = setBySetup(definition);
  for (const step of stepsBeforeRun(definition)) {
    const done = step.done;
    if (done.kind !== 'adjusted' || done.parameter === undefined) continue;
    const id = done.parameter;
    if (bySetup.has(id) || found.some((s) => s.parameter.id === id)) continue;
    const parameter = definition.parameters.find((p) => p.id === id);
    const owner = pieces.find((p) => p.owns.includes(id));
    if (!parameter || parameter.simulated === true || !owner) continue;
    found.push({ parameter, step, piece: owner.id });
  }
  return found;
}

/**
 * The parameters the assembly's own steps set — a slid piece, masses hung, a turned piece, a
 * material or a resistor fitted, a meter's range — and the one drawn to at the release: each has
 * its own step already, never a setting step too.
 */
function setBySetup(definition: ExperimentDefinition): Set<string> {
  const set = new Set<string>();
  const w = definition.workspace;
  if (!w) return set;
  const owned = (piece: string) => w.pieces.find((p) => p.id === piece)?.owns ?? [];
  for (const s of w.setup) {
    if (s.slides) set.add(s.slides.parameter);
    if (s.sums) set.add(s.sums.parameter);
    if (s.by === 'turn') for (const id of owned(s.place)) set.add(id);
    const c = s.connect;
    if (c?.configuration) set.add(c.configuration.parameter);
    for (const id of c?.resistances ?? []) set.add(id);
    if (c?.range) set.add(c.range);
  }
  // A material is chosen by fitting it (or the piece that is it): its parameters with it.
  for (const material of w.materials) {
    if (material.sets) set.add(material.sets.parameter);
    for (const also of material.alsoSets ?? []) set.add(also.parameter);
  }
  if (w.release?.parameter) set.add(w.release.parameter);
  return set;
}

/**
 * The milestones the guide ticks a step by, kept as the station's entity states
 * (`milestone.<id>`, read by the task system): its notes' and its settings'.
 */
export function guideMilestones(definition: ExperimentDefinition): ReadonlySet<string> {
  const set = new Set<string>();
  for (const note of definition.guideNotes) if (note.milestone) set.add(note.milestone);
  for (const s of guideSettings(definition)) set.add(settingMilestone(s.parameter.id));
  return set;
}

/** A number as the guide writes it: at most four significant digits, no trailing zeros. */
const num = (value: number, texts: Texts) => decimal(String(Number(value.toPrecision(4))), texts);

/** The values a setting may take, as the guide lists them: its presets, else its range. */
export function settingChoices(parameter: ExperimentParameter, texts: Texts): string {
  if (parameter.presets.length > 0) {
    return decimal(parameter.presets.map((p) => texts.of(p, 'label')).join(', '), texts);
  }
  return `${num(parameter.min, texts)}–${num(parameter.max, texts)}${parameter.unit ? ` ${parameter.unit}` : ''}`;
}

/** A setting's value, as the guide writes it. */
export function settingValue(parameter: ExperimentParameter, value: number, texts: Texts): string {
  const preset = parameter.presets.find((p) => p.value === value);
  if (preset) return decimal(texts.of(preset, 'label'), texts);
  return `${num(value, texts)}${parameter.unit ? ` ${parameter.unit}` : ''}`;
}

/** A setting's name as the guide writes it ("Power P"). */
export function settingName(parameter: ExperimentParameter, texts: Texts): string {
  const label = texts.of(parameter, 'label');
  return parameter.symbol && !label.includes(parameter.symbol)
    ? `${label} ${parameter.symbol}`
    : label;
}

/**
 * The setup steps the guide may skip ("Optional — can be skipped"): optional extras, and every
 * step that waits on one (`after`) — never those of a piece in `needed` (what the run or the
 * results need: the guide leads to the results, so it leads through them).
 */
export function skippableSteps(
  setup: readonly SetupStep[],
  needed: ReadonlySet<string> = new Set(),
): Set<string> {
  const skip = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const step of setup) {
      if (skip.has(step.id) || needed.has(step.place)) continue;
      if (step.optional === true || step.after.some((id) => skip.has(id))) {
        skip.add(step.id);
        changed = true;
      }
    }
  }
  return skip;
}

/**
 * Whether a piece is an optional extra: every before-run step that fits it may be skipped, and no
 * step that stays fits anything onto it. A piece no step fits (the base, a ball) is not.
 */
export function optionalPiece(
  setup: readonly SetupStep[],
  skip: ReadonlySet<string>,
  piece: string,
): boolean {
  const before = setup.filter((s) => s.phase !== 'after-run');
  const fits = before.filter((s) => s.place === piece);
  if (fits.length === 0 || !fits.every((s) => skip.has(s.id))) return false;
  return !before.some((s) => s.onto === piece && s.place !== piece && !skip.has(s.id));
}

/**
 * The piece the results are read on (E: "Read the results"): a workspace piece whose item shows
 * them (`showsResults`), one the guide would not skip first; null when none (the Lab tablet then).
 * `needs`: the pieces it needs to show anything — the instruments of the results it shows.
 */
export function resultsPieceOf(
  definition: ExperimentDefinition,
  showsResults: (piece: string) => boolean,
): { readonly piece: string; readonly needs: readonly string[] } | null {
  const w = definition.workspace;
  if (!w) return null;
  const skip = skippableSteps(w.setup);
  const candidates = w.pieces.filter((p) => showsResults(p.id));
  const chosen =
    candidates.find((p) => !optionalPiece(w.setup, skip, p.id)) ?? candidates[0] ?? null;
  if (!chosen) return null;
  const needs = new Set<string>();
  for (const binding of chosen.shows) {
    const id =
      'result' in binding ? binding.result : 'instrument' in binding ? binding.instrument : null;
    const instrument = id ? definition.results.find((r) => r.id === id)?.instrument : undefined;
    if (instrument && instrument !== chosen.id) needs.add(instrument);
  }
  return { piece: chosen.id, needs: [...needs] };
}

/**
 * The pieces the guide never skips where a piece starts the run: that piece, the results', and
 * what the results need.
 */
export function neededPieces(
  definition: ExperimentDefinition,
  showsResults: (piece: string) => boolean,
): Set<string> {
  const needed = new Set<string>();
  const run = runPieceOf(definition);
  // Only where a piece starts the run by hand (a pour's extras stay as they are).
  if (!run || run.way === 'drive') return needed;
  needed.add(run.piece);
  const results = resultsPieceOf(definition, showsResults);
  if (results) {
    needed.add(results.piece);
    for (const p of results.needs) needed.add(p);
  }
  return needed;
}
