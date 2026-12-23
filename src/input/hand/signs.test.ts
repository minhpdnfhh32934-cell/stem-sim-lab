import { describe, expect, it } from 'vitest';
import model from '@data/hand_sign_model.json';
import golden from '../../../tests/fixtures/gestures/hand-signs-golden.json';
// A drawn 3D hand as the real MediaPipe read it (no person): x, y, z of the picture.
import drawn from '../../../tests/fixtures/gestures/drawn-hands.json';
import { signChances, signOf } from './signs';
import type { Point3 } from './types';

const points = (hand: number[][]): Point3[] => hand.map(([x = 0, y = 0, z = 0]) => ({ x, y, z }));
const two: number[][] = drawn.point.image.map(([x = 0, y = 0, z = 0]) => [x, y, z]);
for (let finger = 0; finger < 4; finger += 1) {
  const [x = 0, y = 0, z = 0] = drawn.point.image[5 + finger] ?? [];
  two[9 + finger] = [x - 0.042 - finger * 0.008, y + 0.014, z];
}
const hands = (['point', 'open', 'grab', 'two'] as const).map((pose) => {
  const source = pose === 'two' ? drawn.point : drawn[pose];
  return {
    pose,
    image: pose === 'two' ? points(two) : points(source.image),
    aspect: source.aspect,
  };
});
const moved = (image: Point3[], to: (p: Point3) => Point3) => image.map(to);

describe('the trained hand signs', () => {
  it('gives the chances PyTorch gave', () => {
    expect(golden.hands).toHaveLength(8);
    golden.hands.forEach((hand, i) => {
      const chances = signChances(points(hand), golden.aspect) ?? [];
      expect(chances).toHaveLength(model.poses.length);
      chances.forEach((chance, k) => {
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
    const { image, aspect } = hands.find(({ pose }) => pose === 'open') ?? {
      image: [] as Point3[],
      aspect: 1,
    };
    expect(
      signOf(
        moved(image, (p) => ({ x: 1 - p.x, y: 1 - p.y, z: p.z })),
        aspect,
      ),
    ).toBe('none');
  });

  it('joints that cannot be read say nothing', () => {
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
  });

  it('says a sign only when it is sure', () => {
    const steps = Array.from({ length: 401 }, (_, i) => i / 400);
    const [from, to] = hands;
    const way = steps.map((u) =>
      (from?.image ?? []).map((p, k) => {
        const q = to?.image[k] ?? p;
        return { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u, z: 0 };
      }),
    );
    const tops = way.map((image) => Math.max(...(signChances(image, 4 / 3) ?? [])));
    // Both sides of the limit are met on the way.
    expect(tops.some((top) => top > 0.8 && top < 0.85)).toBe(true);
    expect(tops.some((top) => top > 0.75 && top < 0.8)).toBe(true);
    way.forEach((image, i) => {
      expect(signOf(image, 4 / 3) !== null).toBe((tops[i] ?? 0) >= 0.8);
    });
  });

  it('the model that ships is one that beat the rules on people it had never seen', () => {
    const { people, model: net, rulesIn2d } = model.test;
    expect(people).toBeGreaterThan(4000);
    expect(net.macroF1).toBeGreaterThan(rulesIn2d.macroF1);
    for (const pose of ['grab', 'point', 'open', 'nothing'] as const) {
      // Webcam video made it doubt a pointing finger in photos a little more often ("not sure" counts as
      // not recalled: 97.2 % with photos alone, 96.7 % then), in exchange for reading it far better on
      // webcams; 'nothing' lost its peace and two_up photos to the V sign (97.5 % before, 96.6 % with
      // it). Both bars 0.965: user decisions 18/12/2026.
      expect(net.recall[pose]).toBeGreaterThan(
        pose === 'point' || pose === 'nothing' ? 0.965 : 0.97,
      );
      expect(net.precision[pose]).toBeGreaterThan(0.97);
    }
    // The V (walk back): 98.0 % recalled, 99.5 % right when said, one finger read as V 0.04 %.
    expect(net.recall.two).toBeGreaterThan(0.97);
    expect(net.precision.two).toBeGreaterThan(0.99);
    expect(net.confusion.point.two).toBeLessThan(0.002);
    // A fist is E: it may lose at most about one point against the photo-only model (99.3 %).
    expect(net.recall.grab).toBeGreaterThan(0.98);
  });

  it('reads webcam video of people it had never seen better than before', () => {
    const { people, model: net, rulesIn2d } = model.test.ipnHand;
    expect(people).toBeGreaterThanOrEqual(12);
    // Pointing walks; trained on photos alone it did so 76.6 % of the time and pressed E 3.1 %.
    expect(net.B0A.point).toBeGreaterThan(Math.max(0.8, rulesIn2d.B0A.point));
    expect(net.B0A.grab).toBeLessThan(0.02);
    // A hand doing nothing seldom walks or presses E (photos alone: 5.8 % and 19.2 %).
    // 5.2 % since the V (5.14 %, 4.1 % before; user decision 18/12/2026): in the game replay of these
    // videos resting hands moved less than before (7.1 % against 7.3 %).
    expect(net.D0X.point).toBeLessThan(Math.min(0.052, rulesIn2d.D0X.point));
    // One finger is almost never a V on a webcam (0.16 %): that would walk back.
    expect(net.B0A.two).toBeLessThan(0.005);
    // Nor is a resting hand (0.05 %).
    expect(net.D0X.two).toBeLessThan(0.005);
    expect(net.D0X.grab).toBeLessThan(0.1);
    expect(net.B0A.point).toBeGreaterThan(net.B0A.two);
    expect(net.B0B.two).toBeGreaterThan(net.B0B.point);
  });
});
