import { create } from 'zustand';

/**
 * Is this the Android copy? For what the page shows only (plan #402): Rust stays the real gate
 * (no API key is ever stored on a phone, every AI command needs the age gate). Until `app_info`
 * answers, the WebView's user agent decides (the first-run steps are chosen before it answers);
 * then `useAndroid` sets it from the native channel. Its own file, not android.ts: the safety
 * store reads it, and android.ts imports the topic and teacher stores (an import cycle).
 */
export const usePlatformStore = create<{ android: boolean }>()(() => ({
  android: typeof navigator !== 'undefined' && navigator.userAgent.includes('Android'),
}));

export const isAndroid = (): boolean => usePlatformStore.getState().android;

export const useIsAndroid = (): boolean => usePlatformStore((s) => s.android);
