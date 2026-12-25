import { create } from 'zustand';
import type { ScienceCardData } from '@/science-card/types';

export type Subject = 'physics' | 'chemistry' | 'biology';
export const SUBJECTS: readonly Subject[] = ['physics', 'chemistry', 'biology'];

/** Pointer modes of the stage (toggles like vectors/trail live in the sim store). */
export type StageTool = 'select' | 'drag' | 'ruler' | 'protractor';

/** The tool in effect: a drawing without a scale (`axisUnit` null: a circuit) has nothing to measure. */
export const toolInEffect = (tool: StageTool, axisUnit: string | null | undefined): StageTool =>
  axisUnit === null && (tool === 'ruler' || tool === 'protractor') ? 'select' : tool;

/** Allowed playback speeds (§7.1: ×0.1 – ×4). */
/** Allowed playback speeds (§7.1: ×0.1 – ×4, plus fast-forward for km/h–hour problems). */
export const PLAYBACK_SPEEDS = [0.1, 0.25, 0.5, 1, 2, 4, 10, 100, 1000] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

export type AiStatus = 'offline' | 'cloud';

/** Pages of the Settings dialog (left navigation, one page at a time). */
export const SETTINGS_SECTIONS = [
  'appearance',
  'simulation',
  'camera',
  'ai',
  'teacher',
  'local',
  'runtimes',
  'gpu',
  'knowledge',
  'memory',
  'voice',
  'safety',
  'shortcuts',
  'versions',
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

/**
 * Session state of the workspace (not persisted).
 * Phase 0: only UI state. From Phase 1 the simulation clock is driven by the engine worker;
 * this store will then mirror the worker's state instead of owning it.
 */
export interface WorkspaceState {
  subject: Subject;
  problemText: string;
  activeTool: StageTool;
  /** True when a simulation is loaded. Phase 0: always false. */
  hasSimulation: boolean;
  playing: boolean;
  speed: PlaybackSpeed;
  /** The open lesson's own speed (its scene's `suggestedSpeed`), or null; set by every open. */
  suggestedSpeed: PlaybackSpeed | null;
  /** Simulation time in seconds (SI). */
  simTime: number;
  aiStatus: AiStatus;
  /** Science Card of the open simulation (null when none). */
  scienceCard: ScienceCardData | null;
  settingsOpen: boolean;
  /** Page shown in Settings; kept while the app runs, so reopening lands where the learner was. */
  settingsSection: SettingsSection;

  setSettingsOpen: (open: boolean) => void;
  setSettingsSection: (section: SettingsSection) => void;
  /** Opens Settings on one page, so learners land on the right controls. */
  openSettingsAt: (section: SettingsSection) => void;
  setSubject: (subject: Subject) => void;
  setProblemText: (text: string) => void;
  setActiveTool: (tool: StageTool) => void;
  togglePlaying: () => void;
  setSpeed: (speed: PlaybackSpeed) => void;
  resetSimulation: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>()((set) => ({
  subject: 'physics',
  problemText: '',
  activeTool: 'select',
  hasSimulation: false,
  playing: false,
  speed: 1,
  suggestedSpeed: null,
  simTime: 0,
  aiStatus: 'offline',
  scienceCard: null,
  settingsOpen: false,
  settingsSection: 'appearance',

  setSettingsOpen: (settingsOpen) => {
    set({ settingsOpen });
  },
  setSettingsSection: (settingsSection) => {
    set({ settingsSection });
  },
  openSettingsAt: (settingsSection) => {
    set({ settingsOpen: true, settingsSection });
  },
  setSubject: (subject) => {
    set({ subject });
  },
  setProblemText: (problemText) => {
    set({ problemText });
  },
  setActiveTool: (activeTool) => {
    set({ activeTool });
  },
  togglePlaying: () => {
    // Nothing to play until a simulation exists.
    set((s) => (s.hasSimulation ? { playing: !s.playing } : {}));
  },
  setSpeed: (speed) => {
    set({ speed });
  },
  resetSimulation: () => {
    set({ playing: false, simTime: 0 });
  },
}));
