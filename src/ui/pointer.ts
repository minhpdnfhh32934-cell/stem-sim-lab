import type { LocalizedText } from '@/core/data/dataset';

/**
 * True when the main pointer is a finger (a phone or a tablet): texts then speak of tapping and
 * drop keyboard shortcuts and mouse words ("Ctrl+Enter", "lăn chuột", "Shift+nhấp", "F5").
 * Read once per render; a laptop with a touch screen keeps its mouse texts (its main pointer is
 * the mouse).
 */
export function touchFirst(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

/** A 3D view's hint said for a finger: "pinch to zoom" instead of "scroll", "tap" not "click". */
export function touchWords(text: LocalizedText): LocalizedText {
  return {
    vi: text.vi.replaceAll('cuộn để phóng to', 'chụm hai ngón để phóng to'),
    en: text.en
      .replaceAll('scroll to zoom', 'pinch to zoom')
      .replace(/\bclick\b/g, 'tap')
      .replace(/\bClick\b/g, 'Tap'),
  };
}

/** The hint as the main pointer needs it (see `touchFirst`). */
export function pointerHint(text: LocalizedText): LocalizedText {
  return touchFirst() ? touchWords(text) : text;
}
