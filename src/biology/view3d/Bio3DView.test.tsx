import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
        className="phys3d phys3d--place"
        caption={full}
        captionSummary={summary}
      />,
    );

    const toggle = screen.getByRole('button', { name: /full caption|chú thích đầy đủ/i });
    const pill = screen.getByText(summary).closest('p');
    expect(pill).toHaveClass('bio3d__caption--compact');
    expect(pill).not.toHaveClass('bio3d__caption--expanded');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveClass('icon-btn--lg', 'bio3d__caption-toggle');
    expect(toggle.parentElement).toBe(pill);
    expect(screen.getByText(summary)).toBeInTheDocument();
    const accessibleFullText = screen.getByText(full);
    expect(accessibleFullText).toHaveClass('sr-only');
    expect(accessibleFullText).not.toHaveAttribute('aria-hidden', 'true');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(pill).toHaveClass('bio3d__caption--expanded');
    expect(
      screen.getAllByText(full).some((node) => node.getAttribute('aria-hidden') === 'true'),
    ).toBe(true);
  });

  it('lets the compact place caption wrap without truncation', () => {
    const css = readFileSync(resolve(__dirname, '../bio.css'), 'utf8');
    const compact = css.match(/\.phys3d--place \.bio3d__caption--compact \{([^}]+)\}/)?.[1];
    const text = css.match(/\.phys3d--place \.bio3d__caption-text \{([^}]+)\}/)?.[1];
    expect(compact).toMatch(/min-height:\s*var\(--target\)/);
    expect(compact).toMatch(/height:\s*auto/);
    expect(compact).toMatch(/max-height:\s*none/);
    expect(compact).not.toMatch(/nowrap|overflow:\s*hidden|ellipsis/);
    expect(text).toMatch(/white-space:\s*normal/);
    expect(text).toMatch(/overflow-wrap:\s*anywhere/);
    expect(text).not.toMatch(/overflow:\s*hidden|ellipsis|nowrap/);
  });
});
