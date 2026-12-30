import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { closeGame, useGameStore } from '@/app/game/gameStore';
import { useProfileStore } from '@/app/learner/profileStore';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { goHome, openTopic } from '@/app/topics';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { challengesFor } from '@/learn/challenges';
import { poeFor } from '@/learn/poe';
import { useProgressStore } from '@/learn/progressStore';
import { lessonOf, lessonSims } from '@/physics/registry';
import { LeftSidebar } from './LeftSidebar';

beforeEach(() => {
  useSettingsStore.setState({ locale: 'vi' });
  useProfileStore.setState({ level: 'foundation' });
  useWorkspaceStore.setState({ subject: 'physics' });
  useProgressStore.getState().reset();
});

describe('library marks: learned, steps left, complete', () => {
  it('an opened topic is "Đã mở" in every subject; physics also shows the steps left', () => {
    useProgressStore.setState({ visited: { freeFall: true, periodicTable: true, mitosis: true } });
    render(<LeftSidebar />);
    // The marks are a description: the button keeps the topic's name.
    const freeFall = screen.getByRole('button', { name: 'Rơi tự do' });
    // Free fall's row has five simulations of its own: all their steps count (#477).
    expect(freeFall).toHaveAccessibleDescription(
      'Có hình 3D. Đã mở — xong 1/15 bước, còn: 4 mô phỏng chưa mở, 5 dự đoán, 5 thử thách',
    );
    // The visible count itself (the hidden description also contains "1/15").
    expect(freeFall.querySelector('.tree__steps')).toHaveTextContent('1/15');
    // The same text on hover and keyboard focus of the whole row.
    expect(freeFall).toHaveAttribute(
      'data-tip',
      'Đã mở — xong 1/15 bước, còn: 4 mô phỏng chưa mở, 5 dự đoán, 5 thử thách',
    );
    // A topic not opened yet is described by its 2D / 3D mark only.
    expect(screen.getByRole('button', { name: 'Ném ngang' })).toHaveAccessibleDescription(
      'Có hình 3D.',
    );
    expect(screen.getByLabelText('1/5 chủ đề đã mở')).toHaveTextContent('1/5');

    for (const [subject, topic, view] of [
      ['chemistry', 'Bảng tuần hoàn', 'Hình 2D.'],
      ['biology', 'Nguyên phân', 'Có hình 3D.'],
    ] as const) {
      act(() => {
        useWorkspaceStore.getState().setSubject(subject);
      });
      expect(screen.getByRole('button', { name: topic })).toHaveAccessibleDescription(
        `${view} Đã mở`,
      );
    }
  });

  it('while searching, a chapter shows how many topics match, not a partial progress', () => {
    useProgressStore.setState({ visited: { freeFall: true } });
    render(<LeftSidebar />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm chủ đề…' }), {
      target: { value: 'ném ngang' },
    });
    expect(screen.queryByLabelText(/chủ đề đã mở/)).toBeNull();
    // The topic and the table-edge alias both match this query.
    expect(screen.getByRole('button', { name: /Động học/ })).toHaveTextContent(/2$/);
  });

  it('every step done → the "Hoàn thành" mark instead of the tick and the count', () => {
    const row = lessonSims('freeFall').filter((s) => lessonOf(s.id) === 'freeFall');
    const ids = row.map((s) => s.id);
    useProgressStore.setState({
      visited: Object.fromEntries(ids.map((id) => [id, true as const])),
      predictions: Object.fromEntries(ids.map((id) => [poeFor(id)!.id, false])),
      challenges: Object.fromEntries(ids.flatMap((id) => challengesFor(id).map((c) => [c.id, 1]))),
    });
    render(<LeftSidebar />);
    const freeFall = screen.getByRole('button', { name: 'Rơi tự do' });
    expect(freeFall).toHaveAccessibleDescription('Có hình 3D. Đã hoàn thành chủ đề');
    // No count any more, but its room is kept: the row does not change its lines.
    expect(freeFall.querySelector('.tree__steps')).toBeEmptyDOMElement();
    expect(freeFall.querySelector('.tree__steps')).toHaveAttribute('data-room', '15/15');
    expect(freeFall.querySelector('.tree__mark')).toHaveAttribute('data-state', 'complete');
  });
});

describe('searching for a simulation of a lesson’s row (#454)', () => {
  const search = (value: string) => {
    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm chủ đề…' }), {
      target: { value },
    });
    return [...document.querySelectorAll('.tree__topic-title')].map((el) => el.textContent);
  };

  it('finds it by its names; without a search the library lists topics only', () => {
    render(<LeftSidebar />);
    const all = search('');
    expect(all).toContain('Rơi tự do');
    expect(all).not.toContain('Đo gia tốc rơi tự do');
    for (const q of ['đo g', 'do g', 'cổng quang'])
      expect(search(q), q).toContain('Đo gia tốc rơi tự do');
    for (const q of ['thước rơi', 'thời gian phản xạ'])
      expect(search(q), q).toEqual(['Thước rơi và thời gian phản xạ']);
    expect(search('rơi tự do')).toEqual(['Rơi tự do', 'Đo gia tốc rơi tự do']);
  });

  it('marks the open simulation while searching, its lesson otherwise: never two rows or none', async () => {
    render(<LeftSidebar />);
    const marked = (q: string) => {
      search(q);
      return [...document.querySelectorAll('[aria-current="true"] .tree__topic-title')].map(
        (el) => el.textContent,
      );
    };
    await act(() => openTopic('gravityTiming'));
    expect(marked('')).toEqual(['Rơi tự do']);
    expect(marked('rơi tự do')).toEqual(['Đo gia tốc rơi tự do']);
    // Also a library topic, opened from the row.
    await act(() => openTopic('fluidFall', { lesson: 'freeFall' }));
    expect(marked('')).toEqual(['Rơi tự do']);
    expect(marked('chất lưu')).toEqual(['Lực cản của chất lưu']);
    act(goHome);
  });
});

describe('2D / 3D marks (user request 01/12/2026)', () => {
  it('every available topic shows "2D" or "3D", the same as topicView', () => {
    render(<LeftSidebar />);
    const freeFall = screen.getByRole('button', { name: 'Rơi tự do' });
    expect(freeFall.querySelector('.tree__view')).toHaveTextContent('3D');
    expect(freeFall.querySelector('.tree__view')).toHaveAttribute('data-view', '3d');
    const incline = screen.getByRole('button', { name: 'Mặt phẳng nghiêng' });
    expect(incline.querySelector('.tree__view')).toHaveTextContent('2D');
    // The visible mark is not part of the name: tests and screen readers find "Rơi tự do".
    expect(freeFall.querySelector('.tree__view')).toHaveAttribute('aria-hidden', 'true');
    const rows = document.querySelectorAll('.tree__topic--button');
    expect(rows.length).toBeGreaterThan(10);
    for (const row of rows) expect(row.querySelector('.tree__view')).not.toBeNull();
  });
});

describe('SimLab 3D entry in the library (#263)', () => {
  it('"SimLab 3D" sits under "Science Studio" and opens the game', () => {
    render(<LeftSidebar />);
    const studio = screen.getByRole('button', { name: /^Science Studio/ });
    const game = screen.getByRole('button', { name: /^SimLab 3D/ });
    expect(studio.compareDocumentPosition(game) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(game);
    expect(useGameStore.getState().open).toBe(true);
    act(() => {
      closeGame();
    });
  });
});
