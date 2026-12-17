import { describe, expect, it } from 'vitest';
import model from '@data/hand_sign_model.json';
import golden from '../../../tests/fixtures/gestures/hand-signs-golden.json';
// A drawn 3D hand as the real MediaPipe read it (no person): x, y, z of the picture.
import drawn from '../../../tests/fixtures/gestures/drawn-hands.json';
import { signChances, signOf } from './signs';
import type { Point3 } from './types';

const points = (hand: number[][]): Point3[] => hand.map(([x = 0, y = 0, z = 0]) => ({ x, y, z }));
const hands = (['point', 'open', 'grab'] as const).map((pose) => ({
  pose,
  image: points(drawn[pose].image),
  aspect: drawn[pose].aspect,
}));
const moved = (image: Point3[], to: (p: Point3) => Point3) => image.map(to);

describe('the trained hand signs', () => {
  it('gives the chances PyTorch gave', () => {
    expect(golden.hands).toHaveLength(8);
    golden.hands.forEach((hand, i) => {
      signChances(points(hand), 1)?.forEach((chance, k) => {
        expect(chance).toBeCloseTo(golden.chances[i]?.[k] ?? Number.NaN, 9);
      });
    });
  });

  it('reads a hand wherever it is, however near, left or right', () => {
    for (const { pose, image, aspect } of hands) {
      expect(signOf(image, aspect)).toBe(pose);
      const small = moved(image, (p) => ({ x: 0.7 + p.x / 4, y: 0.1 + p.y / 4, z: p.z }));
      expect(signOf(small, aspect)).toBe(pose);
      expect(
        signOf(
          moved(image, (p) => ({ ...p, x: 1 - p.x })),
          aspect,
        ),
      ).toBe(pose);
      // The same hand in a picture of other proportions.
      expect(
        signOf(
          moved(image, (p) => ({ ...p, x: p.x * aspect })),
          1,
        ),
      ).toBe(pose);
    }
  });

  it('an open hand hanging down asks for nothing', () => {
    const { image, aspect } = hands[1] ?? { image: [] as Point3[], aspect: 1 };
    expect(
      signOf(
        moved(image, (p) => ({ x: 1 - p.x, y: 1 - p.y, z: p.z })),
        aspect,
      ),
    ).toBe('none');
  });

  it('joints that cannot be read say nothing, nor does a hand between two signs', () => {
    const { image } = hands[0] ?? { image: [] as Point3[] };
    expect(signOf([], 1)).toBeNull();
    expect(signOf(image.slice(0, 20), 1)).toBeNull();
    expect(
      signOf(
        moved(image, () => ({ x: 0.5, y: 0.5, z: 0 })),
        1,
      ),
    ).toBeNull();
    expect(
      signOf(
        moved(image, (p) => ({ ...p, x: Number.NaN })),
        1,
      ),
    ).toBeNull();
    const [point, open] = hands;
    // Somewhere on the way from one sign to the other it is not sure.
    const way = Array.from({ length: 21 }, (_, i) =>
      signOf(
        moved(image, (p) => {
          const to = open?.image[image.indexOf(p)] ?? p;
          return { x: p.x + ((to.x - p.x) * i) / 20, y: p.y + ((to.y - p.y) * i) / 20, z: 0 };
        }),
        point?.aspect ?? 1,
      ),
    );
    expect(way[0]).toBe('point');
    expect(way.at(-1)).toBe('open');
    expect(way).toContain(null);
  });

  it('the model that ships is one that beat the rules on people it had never seen', () => {
    const { people, model: net, rulesIn2d } = model.test;
    expect(people).toBeGreaterThan(4000);
    for (const pose of ['grab', 'point', 'open', 'none'] as const) {
      expect(net.recall[pose]).toBeGreaterThan(0.97);
      expect(net.precision[pose]).toBeGreaterThan(0.97);
      expect(net.recall[pose]).toBeGreaterThan(rulesIn2d.recall[pose]);
    }
  });
});
