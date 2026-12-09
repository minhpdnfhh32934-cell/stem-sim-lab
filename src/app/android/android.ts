import { useEffect } from 'react';
import { exit, onBackButtonPress } from '@tauri-apps/api/app';
import type { PluginListener } from '@tauri-apps/api/core';
import { useLayoutStore } from '@/app/layout/layoutStore';
import { useNavigationStore } from '@/app/navigationStore';
import { getAppInfo } from '@/app/tauri';
import { closeTopic, goHome, isTopicOpen, openLab } from '@/app/topics';
import { closeTeacher } from '@/teacher/teacherStore';
import { usePlatformStore } from './platform';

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
  // The last one on screen: a chat waiting behind a compact drawer keeps its close button.
  const closer = [...document.querySelectorAll<HTMLElement>('[data-back-close]')]
    .reverse()
    .find((el) => !('checkVisibility' in el) || el.checkVisibility());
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
 * On the Android copy only: takes over the Back button, marks the page
 * (`<html data-platform="android">`, read by the rotate notice's CSS) and follows the keyboard.
 */
export function useAndroid(): void {
  useEffect(() => {
    // The on-screen keyboard shrinks the page (MainActivity pads for it): mark it on <html>
    // (android.css hides the "Hỏi thầy" button, which would cover the number being typed) and
    // keep the field being typed in on screen. The app stays landscape, so the tallest height
    // seen is the height without a keyboard.
    let fullHeight = 0;
    const onResize = () => {
      fullHeight = Math.max(fullHeight, window.innerHeight);
      const keyboard = window.innerHeight < fullHeight - 100;
      document.documentElement.toggleAttribute('data-keyboard', keyboard);
      const field = document.activeElement;
      if (keyboard && (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) {
        field.scrollIntoView({ block: 'nearest' });
      }
    };
    const listening = getAppInfo().then((info): Promise<PluginListener> | undefined => {
      // The native channel, once known, replaces the user agent's guess (platform.ts); a failed
      // `app_info` (no channel) keeps the guess.
      if (info.native) usePlatformStore.setState({ android: info.channel === 'android' });
      if (info.channel !== 'android') return undefined;
      document.documentElement.dataset.platform = 'android';
      onResize();
      window.addEventListener('resize', onResize);
      return onBackButtonPress(() => {
        if (!goBack()) void exit(0);
      });
    });
    return () => {
      window.removeEventListener('resize', onResize);
      void listening.then((listener) => listener?.unregister());
    };
  }, []);
}
