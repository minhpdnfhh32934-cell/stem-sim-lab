/**
 * `compute` keeping its last result. The picture, the chips and the chart of a lesson ask for the
 * same run in one update (a step of a slider): it is computed once and they share it, so nobody
 * may change the result.
 */
export function lastResult<A extends readonly number[], R>(
  compute: (...args: A) => R,
): (...args: A) => R {
  let last: { args: A; result: R } | null = null;
  return (...args) => {
    if (!last?.args.every((a, i) => Object.is(a, args[i])))
      last = { args, result: compute(...args) };
    return last.result;
  };
}
