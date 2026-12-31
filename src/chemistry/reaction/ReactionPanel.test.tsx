import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { reactionById } from '../data/reactions';
import { reactionClock } from './clock';
import { ReactionPanel } from './ReactionPanel';
import { lastPosition, selectReaction } from './store';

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

it('another reaction chosen during the opening run stays inside its own steps', () => {
  selectReaction('esterification');
  render(<ReactionPanel />);
  reactionClock.open();
  // The run stands where the next reaction rests: the numbers alone do not tell the two apart.
  const next = lastPosition('h2-o2');
  while ((reactionClock.get()?.at ?? next) < next) reactionClock.advance(1 / 60);
  const name = reactionById('h2-o2')?.name.vi ?? '';
  fireEvent.click(screen.getByText(name));
  reactionClock.rest();
  expect(reactionClock.get()).toMatchObject({ at: next, to: next });
});
