/** Δ_rH°_298 or Δ_fH°_298 with the book's subscripts (text content stays "ΔrH°298"). */
export function DH({ sub }: { sub: 'r' | 'f' }) {
  return (
    <>
      Δ<sub>{sub}</sub>H°<sub>298</sub>
    </>
  );
}
