import { readFileSync } from 'node:fs';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { hookeSpring } from '@/physics/spring/scenes';
import { ParamsPanel } from './ParamsPanel';
import { useSimStore } from './simStore';

/** The names of the rows, top to bottom. */
const names = (root: Element) =>
  [...root.querySelectorAll('.param__label')].map((el) => el.textContent);

it('the first change moves no row: the note is below them, the order and the badges stay', async () => {
  useSimStore.setState({ scene: hookeSpring, params: hookeSpring.defaults, sources: {} });
  const { container } = render(<ParamsPanel />);
  const panel = container.querySelector('.params');
  if (!panel) throw new Error('no panel');
  await userEvent.click(screen.getByRole('button', { name: /^Thêm thông số/ }));
  const first = panel.firstElementChild;
  const before = names(panel);
  const badges = () => panel.querySelectorAll('.param__source').length;
  expect(first).toHaveClass('param');
  expect(before).toHaveLength(hookeSpring.params.length);
  expect(screen.getByText(/^Đang dùng giá trị mặc định/)).toBeInTheDocument();
  // Every row keeps the room of its badge, hidden while the note speaks for all of them.
  expect(badges()).toBe(before.length);
  expect(panel).toHaveClass('params--default');
  expect(readFileSync('src/app/sim/sim.css', 'utf8')).toMatch(
    /\.params--default \.param__source \{\s*visibility: hidden;/,
  );

  // g is the last parameter, in the second group: it stays below b, which is still a default.
  act(() => {
    useSimStore.setState({
      params: { ...hookeSpring.defaults, g: 9.8 },
      sources: { g: 'user' },
    });
  });
  // The note is hidden but keeps its room: a panel scrolled to its end does not shift either.
  expect(screen.getByText(/^Đang dùng giá trị mặc định/)).toHaveAttribute('aria-hidden', 'true');
  expect(readFileSync('src/app/sim/sim.css', 'utf8')).toMatch(
    /\.params__note\[aria-hidden='true'\] \{\s*visibility: hidden;/,
  );
  expect(panel).not.toHaveClass('params--default');
  expect(panel.firstElementChild).toBe(first);
  expect(names(panel)).toEqual(before);
  expect(badges()).toBe(before.length);
});
