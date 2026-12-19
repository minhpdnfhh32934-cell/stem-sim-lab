import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./Bio3DCanvas', () => ({ Bio3DCanvas: () => null }));
vi.mock('./switch', () => ({ Bio3DSwitch: () => null }));

import { Bio3DView } from './Bio3DView';

describe('Bio3DView captions', () => {
  it('starts compact, keeps the full text available, and expands on request', () => {
    const summary = 'Illustration: tower · Background: real photo';
    const full = 'The engine positions the ball; the tower is an illustration.';
    render(
      <Bio3DView
        lesson="freeFall"
        scene={{
          build: () => {
            throw new Error('the canvas is mocked');
          },
          buildKey: 'test',
          label: 'test',
        }}
        caption={full}
        captionSummary={summary}
      />,
    );

    const toggle = screen.getByRole('button', { name: /full caption|chú thích đầy đủ/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveClass('icon-btn--lg');
    expect(screen.getByText(summary)).toBeInTheDocument();
    const accessibleFullText = screen.getByText(full);
    expect(accessibleFullText).toHaveClass('sr-only');
    expect(accessibleFullText).not.toHaveAttribute('aria-hidden', 'true');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getAllByText(full).some((node) => node.getAttribute('aria-hidden') === 'true'),
    ).toBe(true);
  });
});
