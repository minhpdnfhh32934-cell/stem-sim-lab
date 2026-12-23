/** Steel density is an illustrative assumption pending teacher review. */
export const STEEL_SPHERE_DENSITY_ASSUMED = 7850;

/** Diameter implied by a solid sphere of the given mass and the stated density assumption. */
export function steelSphereDiameter(mass: number): number {
  return 2 * Math.cbrt((3 * mass) / (4 * Math.PI * STEEL_SPHERE_DENSITY_ASSUMED));
}
