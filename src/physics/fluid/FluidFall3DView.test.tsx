import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/app/settings/settingsStore';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';

vi.mock('@/biology/view3d/Bio3DView', async () => {
  const React = await import('react');
  return {
    Bio3DView: ({ caption, captionSummary }: { caption?: string; captionSummary?: string }) =>
      React.createElement(
        React.Fragment,
        null,
        React.createElement('div', { 'data-testid': 'caption' }, caption),
        React.createElement('div', { 'data-testid': 'caption-summary' }, captionSummary),
      ),
  };
});

vi.mock('../view3d/place', () => ({ EYE: 1.6, usePlace: () => ({ id: 'field' }) }));

import FluidFall3DView from './FluidFall3DView';

describe('FluidFall3DView place caption', () => {
  afterEach(() => {
    cleanup();
    useSettingsStore.setState({ ...DEFAULT_SETTINGS });
    useSimStore.setState({ params: {}, scrubTime: null, tick: 0 });
    useWorkspaceStore.setState({ simTime: 0, playing: false });
  });

  it.each(['vi', 'en'] as const)('formats the enlarged-ball factor in %s', (locale) => {
    useSettingsStore.setState({ locale });
    useSimStore.setState({
      params: { fluid: 1, m: 0.0001, r: 0.02, cd: 0.47, H: 100 },
      scrubTime: null,
      tick: 0,
    });

    render(<FluidFall3DView />);
    const caption = screen.getByTestId('caption').textContent;
    expect(caption).not.toContain('{factor}');
    expect(caption).toMatch(/\u00d7\s*\d/);
    expect(caption).not.toMatch(locale === 'vi' ? /vẽ to hơn thật/ : /drawn larger than they are/);
    const factor = caption.match(/\u00d7\s*([\d,.]+)/)?.[1] ?? '';
    expect(factor).not.toMatch(/[,.]/);
    expect(screen.getByTestId('caption-summary').textContent.length).toBeLessThanOrEqual(60);
  });
});
