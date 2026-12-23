interface Layer {
  readonly w: readonly (readonly number[])[];
  readonly b: readonly number[];
}

/** What a small network of plain layers (ReLU between them) says of `input`: one chance per answer. */
export function chancesOf(layers: readonly Layer[], input: readonly number[]): number[] {
  const scores = layers.reduce<readonly number[]>(
    (values, { w, b }, layer) =>
      w.map((row, i) => {
        const sum = row.reduce((s, weight, j) => s + weight * (values[j] ?? 0), b[i] ?? 0);
        return layer < layers.length - 1 ? Math.max(0, sum) : sum;
      }),
    input,
  );
  const top = Math.max(...scores);
  const parts = scores.map((v) => Math.exp(v - top));
  const all = parts.reduce((sum, v) => sum + v, 0);
  return parts.map((v) => v / all);
}
