import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('no shader asks for a smooth step from a higher edge to a lower: GLSL leaves it undefined', () => {
  const asked = readdirSync(__dirname, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
    .flatMap((file) =>
      [
        ...readFileSync(join(__dirname, file), 'utf8').matchAll(
          /smoothstep\(\s*(-?\s*[\d.]+),\s*(-?\s*[\d.]+),/g,
        ),
      ].map(([, a = '', b = '']) => ({ file, from: a, to: b })),
    );
  const edge = (text: string) => Number(text.replace(/\s/g, ''));
  expect(asked.length).toBeGreaterThan(20);
  expect(asked.filter(({ from, to }) => edge(from) >= edge(to))).toEqual([]);
});
