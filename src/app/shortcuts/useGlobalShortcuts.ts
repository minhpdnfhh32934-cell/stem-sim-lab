import { useEffect } from 'react';
import { useLayoutStore } from '@/app/layout/layoutStore';
import { useNavigationStore } from '@/app/navigationStore';
import { openProject, saveProject } from '@/app/project/actions';
import { redo, undo } from '@/app/project/undo';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore, type StageTool } from '@/app/workspaceStore';
import { useModuleStore } from '@/modules/moduleStore';
import { useCommandPalette } from '@/app/command/commands';
import {
  isActivationTarget,
  isEditableTarget,
  matchShortcut,
  stopReload,
  type ShortcutAction,
} from './shortcuts';

const TOOL_FOR_ACTION: Partial<Record<ShortcutAction, StageTool>> = {
  toolSelect: 'select',
  toolDrag: 'drag',
  toolRuler: 'ruler',
  toolProtractor: 'protractor',
};

/**
 * Actions on the lab's open topic. The topic stays open behind the AI Teacher page, but the
 * learner cannot see it there (or on the launch page and in Science Studio), so these keys only
 * act while the lab is on screen. Saving, opening, the palette, font size and presentation mode
 * work everywhere, as in the ☰ menu.
 */
const LAB_ONLY: ReadonlySet<ShortcutAction> = new Set<ShortcutAction>([
  'playPause',
  'reset',
  'step',
  'undo',
  'redo',
  'toolSelect',
  'toolDrag',
  'toolRuler',
  'toolProtractor',
  'toolStopwatch',
  'toolFitView',
]);

/** Actions a held key must not flip back and forth at the keyboard's repeat rate. */
const TOGGLES: ReadonlySet<ShortcutAction> = new Set<ShortcutAction>([
  'playPause',
  'presentation',
  'toolStopwatch',
]);

/**
 * Performs a shortcut action. Returns `false` when the action did nothing, so the key event
 * keeps its default behaviour (e.g. Esc still closes an open dialog).
 */
function runAction(action: ShortcutAction): boolean {
  if (LAB_ONLY.has(action) && useNavigationStore.getState().screen !== 'lab') return false;
  const layout = useLayoutStore.getState();
  const workspace = useWorkspaceStore.getState();
  const settings = useSettingsStore.getState();
  const clock = useModuleStore.getState().active?.view.clock;
  const frame = clock?.get();

  switch (action) {
    case 'playPause':
      if (clock && frame) {
        clock.play(!frame.playing);
        return true;
      }
      if (!workspace.hasSimulation) return false;
      sim.togglePlay();
      return true;
    case 'reset':
      if (clock && frame) {
        clock.reset();
        return true;
      }
      if (!workspace.hasSimulation) return false;
      sim.reset();
      return true;
    case 'step':
      if (clock && frame) {
        clock.step();
        return true;
      }
      if (!workspace.hasSimulation) return false;
      sim.step();
      return true;
    case 'undo':
      return undo();
    case 'redo':
      return redo();
    case 'save':
      void saveProject();
      return true;
    case 'open':
      void openProject();
      return true;
    case 'presentation':
      layout.setPresentation(!layout.presentation);
      return true;
    case 'exitPresentation':
      if (!layout.presentation) return false;
      layout.setPresentation(false);
      return true;
    case 'fontLarger':
      settings.stepFontScale(1);
      return true;
    case 'fontSmaller':
      settings.stepFontScale(-1);
      return true;
    case 'toolStopwatch':
      if (!workspace.hasSimulation) return false;
      useSimStore.setState((s) => ({ stopwatch: !s.stopwatch }));
      return true;
    case 'commandPalette':
      useCommandPalette.getState().setOpen(true);
      return true;
    case 'shortcutSheet':
      workspace.openSettingsAt('shortcuts');
      return true;
    case 'toolFitView':
      if (!workspace.hasSimulation) return false;
      useSimStore.setState((s) => ({ fitRequest: s.fitRequest + 1 }));
      return true;
    default: {
      const tool = TOOL_FOR_ACTION[action];
      // Tools other than "select" need a loaded simulation.
      if (!tool || (tool !== 'select' && !workspace.hasSimulation)) return false;
      workspace.setActiveTool(tool);
      return true;
    }
  }
}

/** Installs the app-wide keyboard shortcuts on `window`. Mount once, in the app shell. */
export function useGlobalShortcuts(): void {
  useEffect(() => {
    /** Did the last action do something? A held key keeps that answer. */
    let acted = false;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return; // respect IME (Vietnamese Telex/VNI)
      stopReload(e);
      // Space/Enter on a focused button, tab or radio must press that control.
      if ((e.key === ' ' || e.key === 'Enter') && isActivationTarget(e.target)) return;
      // A modal dialog (Settings) owns the keyboard, except for its own Esc handling.
      if (document.querySelector('dialog[open]')) return;
      // Settings asked for, its code still loading: the same, and Esc withdraws it.
      const { settingsOpen, setSettingsOpen } = useWorkspaceStore.getState();
      if (settingsOpen) {
        if (e.key === 'Escape') setSettingsOpen(false);
        return;
      }
      const action = matchShortcut(e, isEditableTarget(e.target));
      if (!action) return;
      if (!e.repeat || !TOGGLES.has(action)) acted = runAction(action);
      if (acted) e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}
