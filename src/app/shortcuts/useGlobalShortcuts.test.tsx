import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useNavigationStore, type AppScreen } from '@/app/navigationStore';
import { useLayoutStore } from '@/app/layout/layoutStore';
import { sim } from '@/app/sim/runtime';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { useGlobalShortcuts } from './useGlobalShortcuts';

const undo = vi.hoisted(() => ({ undo: vi.fn(() => true), redo: vi.fn(() => true) }));
vi.mock('@/app/project/undo', () => undo);

function press(key: string, ctrlKey = false, repeat = false): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    key,
    ctrlKey,
    repeat,
    bubbles: true,
    cancelable: true,
  });
  window.dispatchEvent(e);
  return e;
}

describe('global shortcuts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    undo.undo.mockClear();
    undo.redo.mockClear();
    useNavigationStore.getState().setScreen('home');
  });

  it.each<AppScreen>(['teacher', 'studio', 'home'])(
    'leave the hidden lab topic alone on the %s screen',
    (screen) => {
      const play = vi.spyOn(sim, 'togglePlay').mockImplementation(() => undefined);
      useWorkspaceStore.setState({ hasSimulation: true, activeTool: 'select' });
      useNavigationStore.getState().setScreen(screen);
      renderHook(() => {
        useGlobalShortcuts();
      });
      expect(press('z', true).defaultPrevented).toBe(false);
      expect(press(' ').defaultPrevented).toBe(false);
      press('y', true);
      expect(undo.undo).not.toHaveBeenCalled();
      expect(undo.redo).not.toHaveBeenCalled();
      expect(play).not.toHaveBeenCalled();
    },
  );

  it('wait for Settings asked for but still loading (#481); Esc withdraws it', () => {
    useNavigationStore.getState().setScreen('lab');
    useWorkspaceStore.getState().setSettingsOpen(true);
    renderHook(() => {
      useGlobalShortcuts();
    });
    press('F5');
    press('z', true);
    expect(useLayoutStore.getState().presentation).toBe(false);
    expect(undo.undo).not.toHaveBeenCalled();
    press('Escape');
    expect(useWorkspaceStore.getState().settingsOpen).toBe(false);
    press('z', true);
    expect(undo.undo).toHaveBeenCalledTimes(1);
  });

  it('act on the open topic in the lab', () => {
    const play = vi.spyOn(sim, 'togglePlay').mockImplementation(() => undefined);
    useWorkspaceStore.setState({ hasSimulation: true });
    useNavigationStore.getState().setScreen('lab');
    renderHook(() => {
      useGlobalShortcuts();
    });
    expect(press('z', true).defaultPrevented).toBe(true);
    press(' ');
    expect(undo.undo).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it.each<AppScreen>(['lab', 'home', 'teacher'])(
    'Ctrl+/ opens Settings on the shortcut list, on the %s screen too (#195)',
    (screen) => {
      useWorkspaceStore.setState({ settingsOpen: false, settingsSection: 'appearance' });
      useNavigationStore.getState().setScreen(screen);
      renderHook(() => {
        useGlobalShortcuts();
      });
      expect(press('/', true).defaultPrevented).toBe(true);
      expect(useWorkspaceStore.getState().settingsOpen).toBe(true);
      expect(useWorkspaceStore.getState().settingsSection).toBe('shortcuts');
    },
  );

  it('F5 and Ctrl+R never reload the app, also behind an open dialog', () => {
    renderHook(() => {
      useGlobalShortcuts();
    });
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    try {
      expect(press('F5').defaultPrevented).toBe(true);
      expect(press('r', true).defaultPrevented).toBe(true);
      expect(useLayoutStore.getState().presentation).toBe(false);
    } finally {
      dialog.remove();
    }
    expect(press('r', true).defaultPrevented).toBe(true);
  });

  it('a held Space plays or pauses once, and a held Ctrl+Z still repeats', () => {
    const play = vi.spyOn(sim, 'togglePlay').mockImplementation(() => undefined);
    useWorkspaceStore.setState({ hasSimulation: true, settingsOpen: false });
    useNavigationStore.getState().setScreen('lab');
    renderHook(() => {
      useGlobalShortcuts();
    });
    press(' ');
    // The page must not scroll under a key that was used.
    for (let i = 0; i < 10; i++) expect(press(' ', false, true).defaultPrevented).toBe(true);
    expect(play).toHaveBeenCalledTimes(1);
    press('z', true);
    press('z', true, true);
    expect(undo.undo).toHaveBeenCalledTimes(2);
    // Nothing to play: a held Space scrolls the page as usual.
    useNavigationStore.getState().setScreen('home');
    press(' ');
    expect(press(' ', false, true).defaultPrevented).toBe(false);
  });
});
