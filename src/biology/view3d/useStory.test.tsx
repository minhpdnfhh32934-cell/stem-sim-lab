import { act, render } from '@testing-library/react';
import { Profiler, type ReactNode } from 'react';
import { afterEach, expect, it } from 'vitest';
import { operonClock } from '../operon/clock';
import { operon } from '../operon/model';
import { storyOf } from '../operon/operon3d/layout';
import { OperonPanel } from '../operon/OperonViews';
import { restoreOperon, useOperon } from '../operon/store';
import { useStory } from './useStory';

afterEach(() => {
  act(() => {
    operonClock.speed.set(1);
    operonClock.reset();
  });
});

/** Renders during one second of playing, sixty beats. */
function renders(ui: ReactNode, speed: number): number {
  let n = 0;
  render(
    <Profiler id="x" onRender={() => n++}>
      {ui}
    </Profiler>,
  );
  act(() => {
    restoreOperon({ lactose: true });
    operonClock.speed.set(speed);
    operonClock.reset();
    operonClock.play(true);
  });
  n = 0;
  for (let i = 0; i < 60; i++)
    act(() => {
      operonClock.advance(1 / 60);
    });
  return n;
}

function Story() {
  useStory(useOperon, operonClock, storyOf(operon(useOperon.getState())));
  return null;
}

it.each([0.5, 1, 2])('at ×%d a 3D story renders ten times a second at most (#481)', (speed) => {
  const n = renders(<Story />, speed);
  expect(n).toBeGreaterThan(5);
  expect(n).toBeLessThanOrEqual(11);
});

it('its panel stands still while the story plays', () => {
  expect(renders(<OperonPanel />, 1)).toBe(0);
});
