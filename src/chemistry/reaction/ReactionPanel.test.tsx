import { render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ReactionPanel } from './ReactionPanel';
import { selectReaction } from './store';

afterEach(() => {
  vi.restoreAllMocks();
});

it('brings the open reaction into view in its list', () => {
  selectReaction('sn2-ch3br');
  // A 200 px list at the top; the selected row lies at 500 px.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.getAttribute('role') === 'listbox'
      ? new DOMRect(0, 0, 200, 200)
      : new DOMRect(0, 500, 200, 30);
  });
  render(<ReactionPanel />);
  const list = screen.getByRole('listbox');
  expect(within(list).getByRole('option', { selected: true })).toBeInTheDocument();
  expect(list.scrollTop).toBe(415);
});
