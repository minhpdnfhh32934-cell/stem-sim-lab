import type { LocalizedTex, LocalizedText } from '@/core/data/dataset';
import type { Dimension } from '@/core/units';
import type { Locale } from '@/app/i18n/types';
import type { ScienceCardData } from '@/science-card/types';
import type { ComponentType } from 'react';
import type { Camera } from './render/camera';

/** All scene parameters are numbers in SI (choices/toggles are encoded as numbers). */
export type Params = Record<string, number>;

/** Where a parameter value came from — shown to the user (§2.1). */
export type ParamSource = 'problem' | 'default' | 'user';

export interface ChoiceOption {
  value: number;
  label: LocalizedText;
}

export interface ParamDef {
  key: string;
  label: LocalizedText;
  /** KaTeX symbol, e.g. "v_0"; `{ vi, en }` when the textbooks write it differently (#258). */
  symbol: LocalizedTex;
  kind: 'number' | 'choice' | 'toggle';
  /** Physical dimension (for unit conversion); omit for dimensionless. */
  dim?: Dimension;
  /** Unit shown in the UI (value stored in SI). */
  unit?: string;
  /** Slider range in display units. */
  min?: number;
  max?: number;
  step?: number;
  choices?: ChoiceOption[];
  /** Can be changed while the simulation runs (applied live, counted as intervention). */
  live?: boolean;
  /** Parameter only relevant when `when(params)` is true. */
  when?: (p: Params) => boolean;
}

export interface SeriesDef {
  id: string;
  label: LocalizedText;
  /** Value in SI from the (interpolated) state vector. */
  value: (state: Float64Array, p: Params) => number;
  /** Shown only while true (e.g. body B's curves when "1 vật"); omitted: always shown. */
  when?: (p: Params) => boolean;
  /** Dash pattern (px) for a curve that can lie exactly on another one; omitted: solid. */
  dash?: number[];
  /** Colour token of the body the curve belongs to, as the stage draws it; omitted: by its place. */
  color?: `--chart-${1 | 2 | 3 | 4 | 5 | 6}`;
}

export interface GraphDef {
  id: string;
  title: LocalizedText;
  /** Axis label, e.g. "x (m)". */
  yLabel: LocalizedText;
  series: SeriesDef[];
  /**
   * Horizontal axis: a quantity of the state instead of time (a phase portrait, v against x).
   * With `period` the value wraps (an angle in (−π, π]) and the curve breaks where it jumps.
   */
  x?: { label: LocalizedText; value: (state: Float64Array, p: Params) => number; period?: number };
  /** Fixed curves drawn dashed behind the data, in the axes' SI units (e.g. a separatrix). */
  guides?: (p: Params) => { label: LocalizedText; points: [number, number][] }[];
  /** Phase circle: equal scales, the vector from the origin to the point and its projection on x. */
  phasor?: boolean;
}

export interface Answer {
  id: string;
  label: LocalizedText;
  /** Value in SI. */
  value: number;
  /** Display unit symbol. */
  unit: string;
  /** Independent numerical cross-check of `value` (same unit), when available. */
  check?: number | undefined;
  /**
   * Relative tolerance of `check` when it cannot reach CHECK_TOL (`tolerance.ts`), e.g. a
   * measurement on sampled data; the Science Card says why, and a test proves it is met.
   */
  checkTol?: number;
  /** Decimals the value is always written with, in `unit`: the digits of an instrument ("0,40 s"). */
  decimals?: number;
}

export interface SolutionStep {
  text: LocalizedText;
  /** KaTeX with the numbers already substituted. */
  tex?: string;
}

export interface Solution {
  answers: Answer[];
  steps: SolutionStep[];
  notes?: LocalizedText[];
}

/** Body that the user can pick/drag; positions are read from the state vector. */
export interface BodyDef {
  id: string;
  label: LocalizedText;
  /** World position (m) of the body's centre. */
  position: (state: Float64Array, p: Params) => { x: number; y: number };
  /** Pick radius in metres. */
  radius: (p: Params) => number;
  draggable: boolean;
  /**
   * Dragging sets these parameters (SI) instead of pulling the body in the engine: for a body
   * whose position is an input, not a state (a source on water). Each move restarts the run with
   * the new values, keeping the view; not an intervention.
   */
  dragTo?: (x: number, y: number, p: Params, sources: Record<string, ParamSource>) => Params;
  /**
   * Whether the body is part of the scene for these params (default: always). An inactive
   * body is neither drawn by the scene nor pickable or shown in the Inspector.
   */
  active?: (p: Params) => boolean;
  /** Properties listed in the Inspector while selected (SI values + display unit). */
  properties?: (
    state: Float64Array,
    p: Params,
  ) => { label: LocalizedText; symbol: LocalizedTex; value: number; unit: string }[];
}

export interface DrawOptions {
  vectors: boolean;
  /** The user dragged/changed something mid-run: analytic predictions no longer apply. */
  intervened: boolean;
  trail: boolean;
  selected: string | null;
  locale: Locale;
  colors: ThemeColors;
  time: number;
}

export interface ThemeColors {
  text: string;
  muted: string;
  faint: string;
  grid: string;
  gridMajor: string;
  ground: string;
  body: string;
  bodyAlt: string;
  /** Real things at true size (`--place-*`, as in 3D); never a chart colour. */
  wood: string;
  carton: string;
  ball: string;
  metal: string;
  paint: string;
  accent: string;
  velocity: string;
  acceleration: string;
  force: string;
  spring: string;
  /** A line saying the picture no longer holds (--warning). */
  warning: string;
  panel: string;
  /** The stage background (--bg-stage): label halos, so they melt into it. */
  stage: string;
}

export interface DrawContext {
  ctx: CanvasRenderingContext2D;
  cam: Camera;
  state: Float64Array;
  p: Params;
  opts: DrawOptions;
}

export interface WorldBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/** A physics topic: parameters, engine, analytic solution, card, graphs and drawing. */
export interface PhysicsScene {
  id: string;
  engineId: string;
  /**
   * The engine has no end of its own: the run goes on until paused (#205 C1). The recorded
   * history keeps its latest stretch (graphs, data table, CSV, scrubbing slide with it).
   */
  endless?: boolean;
  /** Time of one lap (s) of an endless orbit: body and trail (the latest lap) come from `exactState`. */
  period?: (p: Params) => number;
  /** The engine pulls two bodies at once (one per hand); without it a second hand must wait. */
  twoDrags?: boolean;
  title: LocalizedText;
  params: ParamDef[];
  /**
   * Parameters a problem must state for the scene to be meaningful. When the AI cannot
   * find them in the problem, the confirmation table asks the user instead of guessing.
   */
  required: string[];
  /** Default parameter values (SI). Gravity is filled from Settings when `usesGravity`. */
  defaults: Params;
  usesGravity: boolean;
  /**
   * Recomputes parameters that are still at their default from the ones the problem gave
   * (e.g. a time span long enough to see the cars meet). Never overrides problem/user values.
   */
  autoDefaults?: (p: Params, sources: Record<string, ParamSource>) => Params;
  /** Playback speed that shows the whole run in a few seconds (e.g. ×100 for hour-long trips). */
  suggestedSpeed?: (p: Params) => number;
  /** Maps scene parameters to the engine's parameters (identity when omitted). */
  engineParams?: (p: Params) => Params;
  /**
   * The engine's state at any time of an untouched run, from its closed form (engine parameters).
   * A replay reads it instead of the line between two samples, which is wrong across an event
   * shorter than a sample (a stiff spring pushes for a few milliseconds).
   */
  exactState?: (p: Params, t: number) => Float64Array;
  /** Stops/validates parameter combinations; returns localized error messages. */
  validate?: (p: Params) => LocalizedText[];
  scienceCard: (p: Params) => ScienceCardData;
  solve: (p: Params, locale: Locale) => Solution;
  graphs: GraphDef[];
  bodies: BodyDef[];
  /** World region to frame on load. */
  view: (p: Params) => WorldBounds;
  draw: (dc: DrawContext) => void;
  /** Trail point (world) for the trail tool, per body index. */
  trail?: (state: Float64Array, p: Params) => { x: number; y: number }[];
  /**
   * The picture's vertical axis is drawn this many times larger than world metres (e.g. a tiny
   * wave amplitude). Grid labels, ruler and protractor divide it out. Omitted: 1.
   */
  yStretch?: (p: Params) => number;
  /** Unit of the axes' numbers when it is not a length ("a" of an orbit); null: a diagram, no axes. */
  axisUnit?: string | null;
  /**
   * One-click changes offered under the `validate` messages (e.g. "use the nearest resonance").
   * Applied only when the learner presses one, never automatically.
   */
  fixes?: (p: Params) => { label: LocalizedText; params: Params }[];
  /**
   * A 3D view of the same scene (#302): a `lazy()` component made once in the scene's file, so it
   * loads only when the learner picks 3D. It reads the same parameters (`useSimStore`) and engine
   * state (`sim.renderState`) as the canvas. The scene's id must be listed in the 3D kit's
   * lessons (`OPT_IN_3D`, `src/biology/view3d/prefs.ts`).
   */
  view3d?: ComponentType;
}
