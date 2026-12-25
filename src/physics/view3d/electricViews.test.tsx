import type { ComponentProps, ComponentType } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/app/settings/settingsStore';
import { useSimStore } from '@/app/sim/simStore';
import type { Bio3DView } from '@/biology/view3d/Bio3DView';
import { testKit } from '@/biology/view3d/testing';
import Current3DView from '../current/Current3DView';
import { electricCurrent } from '../current/scenes';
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
