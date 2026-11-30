import { useEffect } from 'react';
import { exit, onBackButtonPress } from '@tauri-apps/api/app';
import type { PluginListener } from '@tauri-apps/api/core';
import { useLayoutStore } from '@/app/layout/layoutStore';
import { useNavigationStore } from '@/app/navigationStore';
import { getAppInfo } from '@/app/tauri';
import { closeTopic, goHome, isTopicOpen, openLab } from '@/app/topics';
import { closeTeacher } from '@/teacher/teacherStore';

/**
 * What Android's Back button does (plan #364): it closes the top layer first (a dialog, then an
 * overlay whose close button is marked `data-back-close`, then a drawer or presentation mode),
 * then goes one screen back (topic → lab home → launch page). False when there is nothing left
 * to go back to: the launch page, where Back leaves the app.
 */
export function goBack(): boolean {
  const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
  const dialog = dialogs[dialogs.length - 1];
  if (dialog) {
    // What Esc does: a dialog may refuse to close (the age question must be answered).
    if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
    return true;
  }
  const closers = document.querySelectorAll<HTMLElement>('[data-back-close]');
  const closer = closers[closers.length - 1];
  if (closer) {
    closer.click();
    return true;
  }
  const layout = useLayoutStore.getState();
  if (layout.compactPanel) {
    layout.setCompactPanel(null);
    return true;
  }
  if (layout.presentation) {
    layout.setPresentation(false);
    return true;
  }
  switch (useNavigationStore.getState().screen) {
    case 'teacher':
      closeTeacher();
      return true;
    case 'studio':
      openLab();
      return true;
    case 'lab':
      if (isTopicOpen()) closeTopic();
      else goHome();
      return true;
    case 'home':
      return false;
  }
}

/**
 * On the Android copy only: takes over the Back button and marks the page
 * (`<html data-platform="android">`, read by the rotate notice's CSS).
 */
export function useAndroid(): void {
  useEffect(() => {
    const listening = getAppInfo().then((info): Promise<PluginListener> | undefined => {
      if (info.channel !== 'android') return undefined;
      document.documentElement.dataset.platform = 'android';
      return onBackButtonPress(() => {
        if (!goBack()) void exit(0);
      });
    });
    return () => {
      void listening.then((listener) => listener?.unregister());
    };
  }, []);
}
