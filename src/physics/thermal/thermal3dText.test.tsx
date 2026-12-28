import type { ComponentProps } from 'react';
import { cleanup, render } from '@testing-library/react';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/app/settings/settingsStore';
import type { Bio3DView } from '@/biology/view3d/Bio3DView';
import { testKit } from '@/biology/view3d/testing';
import { Thermal3DView } from './Thermal3DView';
import { heatingPlan, totalTime, type HeatingInput } from './model';
import { useThermalStore } from './store';

type ViewProps = ComponentProps<typeof Bio3DView>;
const stage = vi.hoisted((): { props: unknown } => ({ props: null }));
vi.mock('@/biology/view3d/Bio3DView', () => ({
  Bio3DView: (props: ViewProps) => {
    stage.props = props;
    return null;
  },
}));
// jsdom cannot decode the photo of the workshop: the plain stage.
vi.mock('../view3d/place', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../view3d/place')>()),
  usePlace: () => null,
}));

afterEach(() => {
  cleanup();
  useSettingsStore.setState({ ...DEFAULT_SETTINGS });
  useThermalStore.setState(useThermalStore.getInitialState());
});

/** What the label above the particles says at each of the times. */
function said(plan: HeatingInput, taus: readonly number[], locale: 'vi' | 'en') {
  useSettingsStore.setState({ locale });
  useThermalStore.setState(plan);
  render(<Thermal3DView top={null} />);
  cleanup();
  const { kit } = testKit();
  const scene = (stage.props as ViewProps).scene.build(kit);
  const label = kit.scene.children.find(
    (o): o is CSS2DObject => o instanceof CSS2DObject && o.element.textContent.startsWith('t ='),
  );
  const words = taus.map((tau) => {
    scene.setTime?.(tau);
    return label?.element.textContent;
  });
  kit.dispose();
  return words;
}

describe('the words of the heating in 3D', () => {
  // The heater of the picture is off at both ends of the run: nothing warms up, melts or boils there.
  const run = (plan: HeatingInput) => {
    const stages = heatingPlan(plan);
    return [0, ...stages.map((s) => s.start + s.dt / 2), totalTime(stages)];
  };

  it('ice: a solid at rest, then each stage, boiled away at the end', () => {
    const ice: HeatingInput = { preset: 'ice', m: 1, t0: -10, P: 2000, eff: 1 };
    expect(said(ice, run(ice), 'vi')).toEqual([
      't = −10 °C · thể rắn',
      't = −5 °C · thể rắn đang nóng lên',
      't = 0 °C · đang nóng chảy',
      't = 50 °C · thể lỏng đang nóng lên',
      't = 100 °C · đang sôi',
      't = 100 °C · đã hóa hơi hết',
    ]);
    expect(said(ice, run(ice), 'en')).toEqual([
      't = −10 °C · a solid',
      't = −5 °C · a solid warming up',
      't = 0 °C · melting',
      't = 50 °C · a liquid warming up',
      't = 100 °C · boiling',
      't = 100 °C · fully boiled away',
    ]);
  });

  it('a metal ends fully melted; a liquid is one before the heater is on', () => {
    const iron: HeatingInput = { preset: 'iron', m: 1, t0: 20, P: 2000, eff: 1 };
    const mercury: HeatingInput = { preset: 'mercury', m: 1, t0: 20, P: 1000, eff: 1 };
    const ends = (plan: HeatingInput, locale: 'vi' | 'en') =>
      said(plan, [0, totalTime(heatingPlan(plan))], locale).map((s) => s?.split(' · ')[1]);
    expect(ends(iron, 'vi')).toEqual(['thể rắn', 'đã nóng chảy hết']);
    expect(ends(iron, 'en')).toEqual(['a solid', 'fully melted']);
    expect(ends(mercury, 'vi')).toEqual(['thể lỏng', 'đã hóa hơi hết']);
    expect(ends(mercury, 'en')).toEqual(['a liquid', 'fully boiled away']);
  });
});
