export interface OneEuroOptions {
  minCutoff?: number;
  beta?: number;
  dCutoff?: number;
}

function alpha(cutoff: number, te: number): number {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / te);
}

/**
 * One Euro low-pass filter (Casiez, Roussel, Vogel, CHI 2012) for 1D signals.
 */
export function createOneEuro(o?: OneEuroOptions): {
  filter(x: number, tSeconds: number): number;
  reset(): void;
} {
  const minCutoff = o?.minCutoff ?? 1;
  const beta = o?.beta ?? 0;
  const dCutoff = o?.dCutoff ?? 1;

  let initialized = false;
  let prevTime = 0;
  let xHat = 0;
  let dxHat = 0;

  return {
    filter(x: number, tSeconds: number): number {
      if (!initialized) {
        initialized = true;
        prevTime = tSeconds;
        xHat = x;
        dxHat = 0;
        return x;
      }

      const te = tSeconds - prevTime;
      if (te <= 0) {
        return xHat;
      }

      const dx = (x - xHat) / te;
      dxHat = dxHat + alpha(dCutoff, te) * (dx - dxHat);
      const fc = minCutoff + beta * Math.abs(dxHat);
      xHat = xHat + alpha(fc, te) * (x - xHat);
      prevTime = tSeconds;
      return xHat;
    },

    reset(): void {
      initialized = false;
      prevTime = 0;
      xHat = 0;
      dxHat = 0;
    },
  };
}
