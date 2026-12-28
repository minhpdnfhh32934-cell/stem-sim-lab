import { act, render, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { App } from '@/app/App';
import { useNavigationStore } from '@/app/navigationStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { useLayoutStore } from './layoutStore';

const press = (key: string, ctrlKey = false) => {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, cancelable: true }));
  });
};

it('Settings opens in presentation mode too, where there is no top bar', async () => {
  render(<App />);
  act(() => {
    useNavigationStore.getState().setScreen('lab');
    useLayoutStore.getState().setPresentation(true);
  });
  try {
    expect(document.querySelector('.topbar')).toBeNull();
    press('/', true);
    await waitFor(
      () => {
        expect(document.querySelector('dialog.settings-dialog[open]')).not.toBeNull();
      },
      { timeout: 20_000 },
    );
    act(() => {
      useWorkspaceStore.getState().setSettingsOpen(false);
    });
    expect(document.querySelector('dialog.settings-dialog[open]')).toBeNull();
    expect(useLayoutStore.getState().presentation).toBe(true);
  } finally {
    act(() => {
      useWorkspaceStore.getState().setSettingsOpen(false);
      useLayoutStore.getState().setPresentation(false);
    });
  }
});
