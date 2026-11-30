/**
 * True when the main pointer is a finger (a phone or a tablet): texts then speak of tapping and
 * drop keyboard shortcuts and mouse words ("Ctrl+Enter", "lăn chuột", "Shift+nhấp", "F5").
 * Read once per render; a laptop with a touch screen keeps its mouse texts (its main pointer is
 * the mouse).
 */
export function touchFirst(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}
