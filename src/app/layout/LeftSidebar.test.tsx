import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { closeGame, useGameStore } from '@/app/game/gameStore';
import { useProfileStore } from '@/app/learner/profileStore';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { useProgressStore } from '@/learn/progressStore';
import { LeftSidebar } from './LeftSidebar';

beforeEach(() => {
  useSettingsStore.setState({ locale: 'vi' });
  useProfileStore.setState({ level: 'foundation' });
  useWorkspaceStore.setState({ subject: 'physics' });
  useProgressStore.getState().reset();
});

describe('library marks: learned, steps left, complete', () => {
  it('an opened topic is "Đã học" in every subject; physics also shows the steps left', () => {
    useProgressStore.setState({ visited: { freeFall: true, periodicTable: true, mitosis: true } });
    render(<LeftSidebar />);
    // The marks are a description: the button keeps the topic's name.
    const freeFall = screen.getByRole('button', { name: 'Rơi tự do' });
    expect(freeFall).toHaveAccessibleDescription(
      'Có hình 3D. Đã học — xong 1/3 bước, còn: Dự đoán trước, 1 thử thách',
    );
    // The visible count itself (the hidden description also contains "1/3").
    expect(freeFall.querySelector('.tree__steps')).toHaveTextContent('1/3');
    // The same text on hover and keyboard focus of the whole row.
    expect(freeFall).toHaveAttribute(
      'data-tip',
      'Đã học — xong 1/3 bước, còn: Dự đoán trước, 1 thử thách',
    );
    // A topic not opened yet is described by its 2D / 3D mark only.
    expect(screen.getByRole('button', { name: 'Ném ngang' })).toHaveAccessibleDescription(
      'Có hình 3D.',
    );
    expect(screen.getByLabelText('1/5 chủ đề đã học')).toHaveTextContent('1/5');

    for (const [subject, topic, view] of [
      ['chemistry', 'Bảng tuần hoàn', 'Hình 2D.'],
      ['biology', 'Nguyên phân', 'Có hình 3D.'],
    ] as const) {
      act(() => {
        useWorkspaceStore.getState().setSubject(subject);
      });
      expect(screen.getByRole('button', { name: topic })).toHaveAccessibleDescription(
        `${view} Đã học`,
      );
    }
  });

  it('while searching, a chapter shows how many topics match, not a partial progress', () => {
    useProgressStore.setState({ visited: { freeFall: true } });
    render(<LeftSidebar />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm chủ đề…' }), {
      target: { value: 'rơi' },
    });
    expect(screen.queryByLabelText(/chủ đề đã học/)).toBeNull();
    expect(screen.getByRole('button', { name: /Động học/ })).toHaveTextContent(/1$/);
  });

  it('every step done → the "Hoàn thành" mark instead of the tick and the count', () => {
    useProgressStore.setState({
      visited: { freeFall: true },
      predictions: { 'freeFall.h0': false },
      challenges: { 'freeFall.t2': 1 },
    });
    render(<LeftSidebar />);
    const freeFall = screen.getByRole('button', { name: 'Rơi tự do' });
    expect(freeFall).toHaveAccessibleDescription('Có hình 3D. Đã hoàn thành chủ đề');
    expect(freeFall.querySelector('.tree__steps')).toBeNull();
    expect(freeFall.querySelector('.tree__mark')).toHaveAttribute('data-state', 'complete');
  });
});

describe('2D / 3D marks (user request 01/12/2026)', () => {
  it('every available topic shows "2D" or "3D", the same as topicView', () => {
    render(<LeftSidebar />);
    const freeFall = screen.getByRole('button', { name: 'Rơi tự do' });
    expect(freeFall.querySelector('.tree__view')).toHaveTextContent('3D');
    expect(freeFall.querySelector('.tree__view')).toHaveAttribute('data-view', '3d');
    const third = screen.getByRole('button', { name: 'Định luật III Newton' });
    expect(third.querySelector('.tree__view')).toHaveTextContent('2D');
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
