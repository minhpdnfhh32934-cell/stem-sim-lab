import { act, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { No3dNotice } from './No3dNotice';
import { set3d } from './prefs';
import { NO3D_NOTICE } from './support';
import { Bio3DToolbar } from './switch';

describe('the 2D notice', () => {
  it('says why the 2D picture shows, with nothing to press', () => {
    render(<No3dNotice text="Máy đang chạy chậm" />);
    expect(screen.getByText('Máy đang chạy chậm')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is a chip under the switch on a physics stage, before any chemistry sheet has loaded', () => {
    const sheet = document.createElement('style');
    const sim = readFileSync(resolve(__dirname, '../../app/sim/sim.css'), 'utf8');
    sheet.textContent = `:root { --conf-qual-soft: rgb(1, 2, 3); } ${sim}`;
    document.head.append(sheet);
    act(() => {
      set3d('interference', true); // jsdom has no WebGL: the notice says so
    });
    render(
      <div className="stage__view-switch">
        <Bio3DToolbar lesson="interference" />
      </div>,
    );
    const chip = getComputedStyle(screen.getByText(NO3D_NOTICE.webgl.vi));
    expect(chip.backgroundColor).toBe('rgb(1, 2, 3)');
    expect(chip.padding).toBe('4px 10px');
    expect(chip.maxWidth).toMatch(/px$/); // on one line it hid the picture's own parts
    const group = screen.getByRole('radiogroup');
    const corner = getComputedStyle(group.closest('.stage__view-switch') as HTMLElement);
    // The long line goes below, never beside the switch, which it would push over the picture…
    expect(corner.flexDirection).toBe('column');
    expect(corner.alignItems).toBe('flex-end');
    // …and neither takes the mouse from the picture beside the switch.
    expect(corner.pointerEvents).toBe('none');
    expect(getComputedStyle(group).pointerEvents).toBe('auto');
    sheet.remove();
  });
});
