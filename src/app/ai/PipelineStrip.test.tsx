import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { PipelineStrip } from './PipelineStrip';
import { pipelineSteps } from './pipelineSteps';

describe('pipelineSteps', () => {
  it('lists the stations in order with who does each one', () => {
    const steps = pipelineSteps({ cached: false, needsFix: false });
    expect(steps.map((s) => `${s.id}:${s.actor}`)).toEqual([
      'problem:learner',
      'safety:simlab',
      'read:ai',
      'extract:ai',
      'check:simlab',
      'confirm:learner',
      'compute:simlab',
      'crossCheck:simlab',
      'card:simlab',
    ]);
  });

  it('never gives the AI a computing step', () => {
    const ai = pipelineSteps({ cached: false, needsFix: false }).filter((s) => s.actor === 'ai');
    expect(ai.map((s) => s.id)).toEqual(['read', 'extract']);
  });

  it('waits on the learner: nothing is computed before the confirmation', () => {
    const steps = pipelineSteps({ cached: false, needsFix: false });
    const gate = steps.findIndex((s) => s.status === 'review');
    expect(steps[gate]?.id).toBe('confirm');
    expect(steps.slice(gate + 1).every((s) => s.status === 'pending')).toBe(true);
  });

  it('marks the AI steps as reused when the reading came from the cache', () => {
    const steps = pipelineSteps({ cached: true, needsFix: false });
    expect(steps.filter((s) => s.actor === 'ai').every((s) => s.status === 'cached')).toBe(true);
  });

  it('turns the data check to "needs fixing" when the table has a problem', () => {
    expect(
      pipelineSteps({ cached: false, needsFix: true }).find((s) => s.id === 'check')?.status,
    ).toBe('fix');
  });
});

describe('PipelineStrip', () => {
  afterEach(() => useSettingsStore.setState({ uiMode: 'basic' }));

  it('is folded in Basic and open in Advanced', () => {
    const { container, unmount } = render(<PipelineStrip cached={false} needsFix={false} />);
    expect(container.querySelector('details')?.open).toBe(false);
    unmount();
    useSettingsStore.setState({ uiMode: 'advanced' });
    const open = render(<PipelineStrip cached={false} needsFix={false} />);
    expect(open.container.querySelector('details')?.open).toBe(true);
  });

  it('shows each station with its actor and state', () => {
    render(<PipelineStrip cached={false} needsFix />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(9);
    expect(within(items[4]!).getByText('Cần sửa')).toBeTruthy();
    expect(within(items[5]!).getByText('Cần bạn duyệt')).toBeTruthy();
    expect(within(items[5]!).getByText('Bạn')).toBeTruthy();
    expect(within(items[2]!).getByText('AI')).toBeTruthy();
  });
});
