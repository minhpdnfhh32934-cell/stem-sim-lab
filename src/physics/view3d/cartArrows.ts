/** The arrows on a cart of the Newton lessons: one rule for the 2D and the 3D picture. */
import type { Locale } from '@/app/i18n/types';
import type { SceneKit } from '@/biology/view3d/kit';
import { plain, sym } from '../common/symbols';
import { cargoInput } from '../incline/cargoTow/variants';
import { coastingInput } from '../incline/coastingCart/variants';
import { IS } from '../incline/engine';
import type { Params } from '../types';
import { addMovingArrow, tagBeyond } from './arrow';
import { DYNAMICS_CART, towRopeEndpoints } from './dynamicsProps';

export const CART_VECTORS = ['weight', 'normal', 'pull', 'velocity'] as const;
export type CartVectorId = (typeof CART_VECTORS)[number];
export interface CartVector {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/** The longest force arrow and the fastest speed's arrow of a run (m on the picture). */
export const CART_ARROW = 0.5;
/** Weight and reaction start from the middle of the load, as on the free-body picture. */
export const CART_CENTRE_Y = DYNAMICS_CART.deckTop + 0.25;

/**
 * The arrows of one run, moved in place by `at` (nothing is allocated per frame). The forces share
 * one scale, so their lengths compare as the forces do (a 60 N pull beside a weight of 392 N is
 * short). There is no friction in these two lessons.
 */
export function cartVectors(p: Params, cargo: boolean) {
  const q = cargo ? cargoInput(p) : coastingInput(p);
  const weight = q.m * q.g;
  const force = CART_ARROW / Math.max(weight, q.F);
  const speed = CART_ARROW / Math.max(4, Math.sqrt(q.v0 * q.v0 + (2 * q.F * q.length) / q.m));
  const vectors: Record<CartVectorId, CartVector> = {
    weight: { x: 0, y: CART_CENTRE_Y, dx: 0, dy: -weight * force },
    normal: { x: 0, y: CART_CENTRE_Y, dx: 0, dy: 0 },
    pull: { x: 0, y: towRopeEndpoints(0, 0).hook[1], dx: q.F * force, dy: 0 },
    velocity: { x: 0, y: CART_CENTRE_Y + 0.15, dx: 0, dy: 0 },
  };
  return function at(state: Float64Array | null, frontX: number) {
    vectors.weight.x = vectors.normal.x = frontX - DYNAMICS_CART.length / 2;
    vectors.pull.x = vectors.velocity.x = frontX;
    vectors.normal.dy = (state?.[IS.N] ?? weight) * force;
    vectors.velocity.dx = (state?.[IS.v] ?? q.v0) * speed;
    return vectors;
  };
}

export const cartLabels = (locale: Locale): Record<CartVectorId, string> => ({
  weight: plain(sym(locale).weight),
  normal: 'N',
  pull: plain(sym(locale).drive),
  velocity: 'v',
});

export function addCartArrows(
  kit: SceneKit,
  o: { place: boolean; cargo: boolean; params: Params; locale: Locale },
) {
  const labels = cartLabels(o.locale);
  const at = cartVectors(o.params, o.cargo);
  const parts = CART_VECTORS.map((id) => {
    const arrow = addMovingArrow(kit, {
      radius: 0.012,
      color: kit.color(id === 'velocity' ? '--chart-1' : '--chart-3'),
      name: `cart-${id}-arrow`,
      // The weight ends under the floor of the plain stage, which would hide its head.
      overlay: o.place || id === 'weight',
    });
    const tag = kit.label(labels[id], [0, 0, 0], 'strong');
    tag.name = `cart-${id}-label`;
    return { id, arrow, tag };
  });
  // Without a place the arrows are solid: on the near side the load does not hide them.
  const z = o.place ? 0 : DYNAMICS_CART.width / 2;
  return {
    update(state: Float64Array | null, frontX: number) {
      const vectors = at(state, frontX);
      for (const { id, arrow, tag } of parts) {
        const { x, y, dx, dy } = vectors[id];
        arrow.set(x, y, z, dx, dy, 0);
        tagBeyond(tag, x, y, z, dx, dy);
        if (id === 'weight') {
          // Beside the arrow: below its tip stand the names of the distances.
          tag.position.y = y + 0.6 * dy;
          tag.center.set(1.3, 0.5);
        } else if (id !== 'normal') {
          // Over its own row: the rope goes on past the tip of the pull.
          tag.position.set(x + 0.03, y + 0.02, z);
          tag.center.set(0, 1);
        }
        tag.visible = arrow.group.visible;
      }
    },
  };
}
