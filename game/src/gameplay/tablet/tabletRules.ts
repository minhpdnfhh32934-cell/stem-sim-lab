import { decimal, type Texts } from '../../core/i18n';
import {
  type ExperimentDefinition,
  type ExperimentParameter,
  shownResults,
} from '../../simulation/experiment';
import type { SessionState } from '../../simulation/ExperimentSession';
import type { ItemDefinition } from '../item';

/** Items with this tag are lab tablets (`items.json`): held, they open the tablet's panel. */
export const TABLET_TAG = 'tablet';
/** How far (m, across the floor) a station's apparatus may be from the tablet to be offered. */
export const TABLET_REACH_M = 3;
/** Farther than this (m) from its station, a connected tablet loses the link. */
export const TABLET_LINK_M = 6;

/** The panel's tabs, in their order. */
export const TABLET_TABS = ['connect', 'graph', 'runs', 'guide', 'simulation'] as const;
export type TabletTab = (typeof TABLET_TABS)[number];

export const isTablet = (item: Pick<ItemDefinition, 'tags'>): boolean =>
  item.tags.includes(TABLET_TAG);

/**
 * Whether a station has something for the tablet to read: a graph of its runs or a result it
 * shows (never an answer kept for the student to find). Readings come from its runs only.
 */
export function hasReadings(definition: ExperimentDefinition): boolean {
  return definition.graphs.length > 0 || shownResults(definition).length > 0;
}

/** What a station offers to read now (`StationView.offered`; absent: everything it has). */
export interface OfferedNow {
  readonly results: ReadonlySet<string>;
  readonly graphs: ReadonlySet<string>;
}

/**
 * Whether a station has something to read now: a reading needs its instrument (Q1). A station
 * assembled by hand is read once a fitted instrument reads something of it (`offered`, the
 * StationSystem's): a result that names its instrument, or a graph with an instrument of its own or
 * of a series — what the settings alone give (the air track's F = m·g) is no reading. A station
 * whose definition names no instrument piece (a desk station, which brings its own: Decision N2-2)
 * reads whatever it offers.
 */
export function readableNow(station: {
  readonly definition: ExperimentDefinition;
  readonly offered?: OfferedNow | undefined;
}): boolean {
  const { definition, offered } = station;
  if (!offered) return hasReadings(definition);
  const measured = (id: string) =>
    definition.measurements.some((m) => m.id === id && m.instrument !== undefined);
  const named =
    definition.results.some((r) => r.instrument !== undefined) ||
    definition.measurements.some((m) => m.instrument !== undefined) ||
    definition.graphs.some((g) => g.instrument !== undefined);
  if (!named) {
    return (
      definition.graphs.some((g) => offered.graphs.has(g.id)) ||
      shownResults(definition).some((r) => offered.results.has(r.id))
    );
  }
  return (
    definition.graphs.some(
      (g) =>
        offered.graphs.has(g.id) && (g.instrument !== undefined || [g.x, ...g.y].some(measured)),
    ) ||
    shownResults(definition).some((r) => r.instrument !== undefined && offered.results.has(r.id))
  );
}

/** The settings of an experiment no real lab can make (D6), in its order. */
export function simulatedParameters(
  definition: Pick<ExperimentDefinition, 'parameters'>,
): ExperimentParameter[] {
  return definition.parameters.filter((p) => p.simulated === true && p.presets.length > 0);
}

/** What a tab needs from the connected station (a `StationView` has it all). */
export interface TabletStation {
  readonly definition: ExperimentDefinition;
  readonly setup: readonly unknown[];
}

/**
 * Which tabs can be opened: Connect always; the others only with a station connected — Graph
 * when it plots its runs, Runs always then, Guide when it has steps, Simulation when it has a
 * setting no real lab can make.
 */
export function tabEnabled(tab: TabletTab, station: TabletStation | null): boolean {
  if (tab === 'connect') return true;
  if (!station) return false;
  switch (tab) {
    case 'graph':
      return station.definition.graphs.length > 0;
    case 'runs':
      return true;
    case 'guide':
      return station.definition.procedure.length > 0 || station.setup.length > 0;
    case 'simulation':
      return simulatedParameters(station.definition).length > 0;
  }
}

/** One choice of a simulated setting: a preset of the model, never another value. */
export interface SimulationChoice {
  readonly value: number;
  readonly label: string;
  /** The real lab's value (the parameter's default: Earth). */
  readonly real: boolean;
}

/** A simulated setting's choices: the default (real) first, then the other presets in order. */
export function simulationChoices(
  parameter: ExperimentParameter,
  texts: Texts,
): SimulationChoice[] {
  const choices = parameter.presets.map((preset) => ({
    value: preset.value,
    label: decimal(texts.of(preset, 'label'), texts),
    real: preset.value === parameter.default,
  }));
  return [...choices.filter((c) => c.real), ...choices.filter((c) => !c.real)];
}

/** A station's state as the tablet names it (its panel's Connect list, its screen). */
export function stateText(state: SessionState, texts: Texts): string {
  switch (state) {
    case 'running':
      return texts.ui('tablet.state.running', 'Running');
    case 'stopped':
      return texts.ui('tablet.state.stopped', 'Stopped');
    case 'completed':
      return texts.ui('tablet.state.completed', 'Run finished');
    default:
      return texts.ui('tablet.state.ready', 'Ready');
  }
}

export function graphIsLive(state: SessionState): boolean {
  return state === 'running';
}

/** The line over the Graph tab: what its graph is of (no run yet: the graph itself says so). */
export function graphLead(state: SessionState, texts: Texts): string {
  if (graphIsLive(state))
    return texts.ui('tablet.graphLead', 'Live: the run in progress, as it is measured.');
  if (state === 'stopped' || state === 'completed')
    return texts.ui('tablet.graphLeadEnded', 'The last run, as it was measured.');
  return '';
}

/**
 * A number that changes whenever a simulated setting of the session changes (the screen draws
 * again then); nothing allocated.
 */
export function simulatedKey(
  definition: Pick<ExperimentDefinition, 'parameters'>,
  values: Readonly<Record<string, number>>,
): number {
  let key = 0;
  const list = definition.parameters;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p?.simulated) key += (i + 1) * (values[p.id] ?? 0);
  }
  return key;
}
