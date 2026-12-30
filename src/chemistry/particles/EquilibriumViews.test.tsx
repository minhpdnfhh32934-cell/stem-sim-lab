import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IntegrationError } from '@/core/ode';
import { withReducedMotion } from '@/ui/three/testing';

const failing = vi.hoisted(() => ({ on: false }));

vi.mock('./equilibrium', async (importOriginal) => {
  const mod = await importOriginal<typeof import('./equilibrium')>();
  return {
    ...mod,
    integrate: (...args: Parameters<typeof mod.integrate>) => {
      if (failing.on) throw new IntegrationError('dopri5: exceeded 1000000 steps');
      return mod.integrate(...args);
    },
  };
});

const { EquilibriumPanel, EquilibriumStage } = await import('./EquilibriumViews');
const { eqClock } = await import('./eqClock');
const { K_MAX, disturb, resetEq, useEqStore } = await import('./eqStore');
const { SYSTEMS, equilibriumConstant, integrate, quotient } = await import('./equilibrium');
const SYSTEM = SYSTEMS.find((s) => s.id === 'a+b-c') ?? SYSTEMS[0]!;

beforeEach(() => {
  resetEq({ systemId: 'a+b-c' });
});

afterEach(() => {
  failing.on = false;
  eqClock.play(false);
});

describe('the reaction on the time bar (#495)', () => {
  const state = () => useEqStore.getState();
  const play = (seconds: number) => {
    eqClock.play(true);
    for (let i = 0; i < seconds * 60; i++) eqClock.advance(1 / 60);
    eqClock.play(false);
  };

  it('plays 2 s of the reaction a second, and any moment is the one the kinetics give', () => {
    play(3);
    expect(state().t).toBeCloseTo(6, 6);
    const { kinetics, T, initial, c } = state();
    const direct = (t: number) => integrate(SYSTEM, kinetics, T, initial, 0, t, t).final;
    for (const sp of ['A', 'B', 'C']) expect(c[sp]).toBeCloseTo(direct(6)[sp] ?? NaN, 9);
    eqClock.seek(2.5);
    expect(state().t).toBe(2.5);
    expect(state().c).toEqual(direct(2.5));
    // The chart ends where the run stands, with no gap behind a jump.
    expect(state().history.t.at(-1)).toBe(2.5);
    eqClock.seek(20);
    const { t } = state().history;
    for (let i = 1; i < t.length; i++) expect((t[i] ?? 0) - (t[i - 1] ?? 0)).toBeLessThan(0.11);
    expect(eqClock.get()).toMatchObject({ at: 20, from: 0, to: 30 });
    expect(eqClock.get()?.text.vi).toBe('t = 20,0 s');
  });

  it('a disturbance belongs to its moment: before it the mixture is undisturbed, after it not', () => {
    eqClock.seek(5);
    disturb('add', 'A');
    disturb('heat');
    eqClock.seek(9);
    const after = { c: state().c, T: state().T };
    expect(after.T).toBeCloseTo(323.15, 9);
    eqClock.seek(4);
    expect(state().T).toBe(298.15);
    expect(state().events).toHaveLength(2);
    eqClock.seek(4.9);
    expect(state().c['A']).toBeCloseTo(
      integrate(SYSTEM, state().kinetics, 298.15, state().initial, 0, 4.9, 4.9).final['A'] ?? NaN,
      9,
    );
    eqClock.seek(9);
    expect(state().T).toBe(after.T);
    for (const sp of ['A', 'B', 'C']) expect(state().c[sp]).toBeCloseTo(after.c[sp] ?? NaN, 9);
    // Another change at an earlier moment: the run goes another way from there.
    eqClock.seek(2);
    disturb('compress');
    expect(state().events).toHaveLength(1);
    eqClock.seek(9);
    expect(state().T).toBe(298.15);
    eqClock.reset();
    expect(state()).toMatchObject({ t: 0, events: [], c: state().initial });
  });

  it('comes to equilibrium: Q = K', () => {
    eqClock.seek(29);
    const { kinetics, T, c } = state();
    expect(quotient(SYSTEM, c) / equilibriumConstant(kinetics, T)).toBeCloseTo(1, 6);
  });

  it('pauses with a learner-friendly message instead of dying when a step fails', () => {
    render(<EquilibriumStage />);
    failing.on = true;
    act(() => {
      play(0.2);
    });
    expect(eqClock.get()?.playing).toBe(false);
    expect(state().stalled).toBe(true);
    expect(screen.getByRole('alert').textContent).toMatch(/tạm dừng|paused/i);
  });
});

describe('EquilibriumPanel inputs', () => {
  it('caps the rate constants at K_MAX', () => {
    render(<EquilibriumPanel />);
    fireEvent.change(screen.getByLabelText('k thuận (298 K)'), { target: { value: '1e12' } });
    expect(useEqStore.getState().kinetics.kf0).toBe(K_MAX);
  });

  it('writes and reads numbers with the decimal comma', () => {
    render(<EquilibriumPanel />);
    const kr = screen.getByLabelText('k nghịch (298 K)');
    expect(kr).toHaveValue('0,25');
    fireEvent.change(kr, { target: { value: '0,5' } });
    expect(useEqStore.getState().kinetics.kr0).toBe(0.5);
  });
});

describe('nothing can react', () => {
  it('Q is undefined, not ∞, and no direction is claimed', () => {
    resetEq({ systemId: 'a+b-c', initial: { A: 0, B: 1, C: 0 } });
    const { container } = render(<EquilibriumStage />);
    expect(container.querySelector('.eq-dir')).toHaveTextContent('Q chưa xác định');
    expect(container.querySelector('.eq-dir')?.textContent).not.toMatch(/NGHỊCH|THUẬN|Q = K/);
    expect(container.querySelector('.eq-qk')).toHaveTextContent('Q = —');
    expect(container.querySelector('.eq-qk')?.textContent).not.toContain('∞');
  });
});

describe('a changed input (#205 C3)', () => {
  const change = () => {
    fireEvent.change(screen.getByLabelText('k thuận (298 K)'), { target: { value: '2' } });
  };

  it('runs again from 0', () => {
    eqClock.seek(4);
    render(<EquilibriumPanel />);
    change();
    expect(eqClock.get()).toMatchObject({ playing: true, at: 0 });
  });

  it('with reduced motion opens paused and waits for the learner; a run they started goes on', () => {
    const restore = withReducedMotion();
    try {
      eqClock.open();
      render(<EquilibriumPanel />);
      change();
      expect(eqClock.get()).toMatchObject({ playing: false, at: 0 });
      eqClock.play(true);
      eqClock.advance(0.1);
      resetEq({ T: 298.15 });
      eqClock.advance(0.2);
      expect(eqClock.get()).toMatchObject({ playing: true, at: 0.4 });
    } finally {
      restore();
    }
  });
});
