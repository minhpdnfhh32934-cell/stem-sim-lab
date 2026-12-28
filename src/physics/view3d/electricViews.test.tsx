import type { ComponentProps, ComponentType } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/app/settings/settingsStore';
import { useSimStore } from '@/app/sim/simStore';
import type { Bio3DView } from '@/biology/view3d/Bio3DView';
import { testKit } from '@/biology/view3d/testing';
import Capacitor3DView from '../capacitor/Capacitor3DView';
import { MODE } from '../capacitor/model';
import { capacitor } from '../capacitor/scenes';
import Current3DView from '../current/Current3DView';
import { electricCurrent } from '../current/scenes';
import Potential3DView from '../potential/Potential3DView';
import type { PotentialScene } from '../potential/scene3d';
import { electricPotential } from '../potential/scenes';
import type { Params, PhysicsScene } from '../types';

type ViewProps = ComponentProps<typeof Bio3DView>;
const stage = vi.hoisted((): { props: unknown } => ({ props: null }));

vi.mock('@/biology/view3d/Bio3DView', () => ({
  Bio3DView: (props: ViewProps) => {
    stage.props = props;
    return (
      <>
        <div data-testid="top">{props.top}</div>
        <div data-testid="caption">{props.caption}</div>
      </>
    );
  },
}));
// jsdom cannot decode the photo of the workshop: the plain stage.
vi.mock('./place', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./place')>()),
  usePlace: () => null,
}));

/** What a view writes, and the names its scene puts up, with their heights. */
function shown(View: ComponentType, scene: PhysicsScene, own: Params, locale: 'vi' | 'en' = 'vi') {
  useSettingsStore.setState({ locale });
  useSimStore.setState({ params: { ...scene.defaults, ...own }, scrubTime: null });
  render(<View />);
  const said = {
    top: screen.getByTestId('top').textContent,
    caption: screen.getByTestId('caption').textContent,
  };
  cleanup();
  const { kit } = testKit();
  (stage.props as ViewProps).scene.build(kit);
  const names = kit.scene.children.flatMap((o) =>
    o instanceof CSS2DObject ? [{ text: o.element.textContent, y: o.position.y }] : [],
  );
  kit.dispose();
  return { ...said, names };
}

afterEach(() => {
  cleanup();
  useSettingsStore.setState({ ...DEFAULT_SETTINGS });
  useSimStore.setState({ params: {}, scrubTime: null });
});

describe('the electric current in 3D', () => {
  it('names no metal: the electron density is the learner’s, copper only by default', () => {
    for (const n of [1e27, electricCurrent.defaults.n ?? NaN, 1.8e29]) {
      const vi = shown(Current3DView, electricCurrent, { n }).caption;
      expect(vi).toContain('một đoạn của dây kim loại trong mạch');
      expect(vi).not.toContain('đồng');
      const en = shown(Current3DView, electricCurrent, { n }, 'en').caption;
      expect(en).toContain('a piece of the metal wire in the circuit');
      expect(en).not.toContain('copper');
    }
  });

  it('says in English too what is only an illustration', () => {
    const { caption } = shown(Current3DView, electricCurrent, {}, 'en');
    expect(caption).toContain('and how bright the lamp is are illustrations too.');
    expect(caption).not.toContain('so are');
  });
});

describe('the drift speed in the caption', () => {
  it.each(['vi', 'en'] as const)(
    'is the model’s v = I/(Sne), slowed down or not (%s)',
    (locale) => {
      const said = [
        { I: 0.1, d: 5e-3 },
        { I: 20, d: 1e-4 },
      ].map((own) => shown(Current3DView, electricCurrent, own, locale).caption);
      for (const caption of said) {
        expect(caption).toContain('v = I/(Sne)');
        expect(caption).not.toContain('nve');
      }
      const slower = locale === 'vi' ? 'chậm hơn thật' : 'times slower than real';
      expect(said.map((c) => c.includes(slower))).toEqual([false, true]);
    },
  );
});

describe('the electric potential in 3D', () => {
  it('says in English that the gap is enlarged, not the number of lines and signs', () => {
    const { caption } = shown(Potential3DView, electricPotential, {}, 'en');
    expect(caption).toContain('the gap is drawn enlarged; the plate width');
    expect(caption).toContain('the length of F are illustrations too.');
    expect(caption).not.toContain('so are');
  });

  it('names the plates by the sign of U, the upper one at V = U', () => {
    const plates = (U: number) =>
      shown(Potential3DView, electricPotential, { U })
        .names.filter((n) => n.text.startsWith('Bản'))
        .sort((a, b) => b.y - a.y)
        .map((n) => n.text);
    expect(plates(36)).toEqual(['Bản (+): V = 36 V', 'Bản (−): V = 0']);
    // Without a voltage neither is charged.
    expect(plates(0)).toEqual(['Bản trên: V = 0 V', 'Bản dưới: V = 0']);
    expect(plates(-36)).toEqual(['Bản (−): V = −36 V', 'Bản (+): V = 0']);
  });
});

describe('the supply of the electric potential', () => {
  it('shows a voltage from its + socket to its − one, whatever the sign of U', () => {
    for (const [U, reads] of [
      [36, '36 V'],
      [0, '0 V'],
      [-36, '36 V'],
    ] as const) {
      shown(Potential3DView, electricPotential, { U });
      const { kit } = testKit();
      const scene = (stage.props as ViewProps).scene.build(kit) as PotentialScene;
      expect(scene.state().display).toBe(reads);
      kit.dispose();
    }
  });
});

describe('the capacitors in 3D', () => {
  it('a bank the lesson refuses stands there without a result, never a crash', () => {
    expect(shown(Capacitor3DView, capacitor, {}).top).toContain('C = 0,9231 µF');
    for (const mode of [MODE.single, MODE.series, MODE.parallel])
      for (const C1 of [-1e-6, 0]) {
        const own = { mode, C1 };
        expect(capacitor.validate?.({ ...capacitor.defaults, ...own })).toHaveLength(1);
        expect(shown(Capacitor3DView, capacitor, own).top, JSON.stringify(own)).toBe('');
      }
  });
});
