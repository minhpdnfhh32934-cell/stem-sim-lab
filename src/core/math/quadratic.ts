/** Real roots of c0 + c1 t + c2 t², without the cancellation of the schoolbook formula. */
export function quadRoots(c0: number, c1: number, c2: number): number[] {
  if (c2 === 0) return c1 === 0 ? [] : [-c0 / c1];
  let disc = c1 * c1 - 4 * c2 * c0;
  if (disc < 0) {
    // A touching meeting (double root) can come out a hair below zero from round-off.
    if (disc < -1e-12 * c1 * c1) return [];
    disc = 0;
  }
  const q = -0.5 * (c1 + (c1 >= 0 ? 1 : -1) * Math.sqrt(disc));
  if (q === 0) return [0];
  return [q / c2, c0 / q];
}
