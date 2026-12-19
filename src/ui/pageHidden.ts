import { isTauri } from '@tauri-apps/api/core';

/**
 * Calls `fn` when the page is hidden or, in the desktop app, its window is minimised (WebView2 in
 * Tauri does not report a minimised window as hidden). Returns the unsubscribe. A camera that must
 * stop when nobody can see it listens here: hand control and the problem-photo camera.
 */
export function onPageHidden(fn: () => void): () => void {
  const h = () => {
    if (document.visibilityState === 'hidden') fn();
  };
  document.addEventListener('visibilitychange', h);
  // WebView2 in Tauri does not report a minimised window as hidden: ask the window itself.
  let unlisten: (() => void) | null = null;
  let gone = false;
  if (isTauri()) {
    import('@tauri-apps/api/window')
      .then(({ getCurrentWindow }) => {
        const win = getCurrentWindow();
        return win.onResized(() => {
          win.isMinimized().then(
            (minimised) => {
              if (minimised) fn();
            },
            () => undefined,
          );
        });
      })
      .then(
        (un) => {
          if (gone) {
            un();
            return;
          }
          unlisten = un;
          // Minimised before the listener existed: no resize event will come.
          import('@tauri-apps/api/window')
            .then(({ getCurrentWindow }) => getCurrentWindow().isMinimized())
            .then(
              (minimised) => {
                if (minimised && !gone) fn();
              },
              () => undefined,
            );
        },
        () => undefined,
      );
  }
  return () => {
    gone = true;
    document.removeEventListener('visibilitychange', h);
    unlisten?.();
  };
}
