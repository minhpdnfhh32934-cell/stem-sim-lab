import { fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Boundary } from './Boundary';

let broken = true;
function Lesson({ name }: { name: string }) {
  useEffect(() => {
    if (broken) throw new RangeError('The radius provided (-1) is negative.');
  });
  return <p>{name}</p>;
}
const reported = vi.fn();

beforeEach(() => {
  broken = true;
  reported.mockClear();
  vi.stubGlobal('reportError', reported);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('a lesson that throws while drawing leaves the rest on screen, and can be tried again', () => {
  render(
    <>
      <p>Thư viện</p>
      <Boundary of="nucleus">
        <Lesson name="Hạt nhân" />
      </Boundary>
    </>,
  );
  expect(screen.getByText('Thư viện')).toBeVisible();
  expect(screen.queryByText('Hạt nhân')).toBeNull();
  expect(screen.getByRole('alert')).toHaveTextContent('Mình chưa hiện được phần này');
  expect(reported).toHaveBeenCalledTimes(1);
  broken = false;
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(screen.getByText('Hạt nhân')).toBeVisible();
});

it('the next lesson starts afresh', () => {
  const view = render(
    <Boundary of="nucleus">
      <Lesson name="Hạt nhân" />
    </Boundary>,
  );
  expect(screen.getByRole('alert')).toBeVisible();
  broken = false;
  view.rerender(
    <Boundary of="gas">
      <Lesson name="Khí lí tưởng" />
    </Boundary>,
  );
  expect(screen.getByText('Khí lí tưởng')).toBeVisible();
});
