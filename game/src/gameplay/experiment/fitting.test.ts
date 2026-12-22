import { describe, expect, it } from 'vitest';
import {
  type FitData,
  finishLeft,
  fitVerdict,
  nextFinish,
  orientVerdict,
  quarterOf,
  wrapAngle,
} from './fitting';

const DEG = Math.PI / 180;

const fit = (over: Partial<FitData> = {}): FitData => ({
  orient: 'any',
  yaw: 0,
  alsoFits: [],
  finish: [],
  ...over,
});

const supply = fit({
  orient: 'free',
  alsoFits: ['leads'],
  finish: [
    { id: 'red', kind: 'plug', label: 'Plug the red lead into the + post' },
    { id: 'black', kind: 'plug', label: 'Plug the black lead into the − post' },
  ],
});

describe('the fit API (Phase N8a)', () => {
  it('rounds a heading to its nearest quarter turn, any sign and size', () => {
    expect(quarterOf(0)).toBe(0);
    expect(quarterOf(44 * DEG)).toBe(0);
    expect(quarterOf(46 * DEG)).toBe(1);
    expect(quarterOf(Math.PI)).toBe(2);
    expect(quarterOf(-90 * DEG)).toBe(3);
    expect(quarterOf(-30 * DEG)).toBe(0);
    expect(quarterOf(450 * DEG)).toBe(1);
    expect(quarterOf(-540 * DEG)).toBe(2);
  });

  it('counts a heading by how the piece goes on', () => {
    expect([0, 1, 2, 3].map((q) => orientVerdict('any', q))).toEqual([
      'right',
      'right',
      'right',
      'right',
    ]);
    expect([0, 1, 2, 3].map((q) => orientVerdict('free', q))).toEqual([
      'right',
      'wrong',
      'wrong',
      'wrong',
    ]);
    expect([0, 1, 2, 3].map((q) => orientVerdict('reversible', q))).toEqual([
      'right',
      'across',
      'wrong',
      'across',
    ]);
    expect([0, 1, 2, 3].map((q) => orientVerdict('keyed', q))).toEqual([
      'right',
      'keyed',
      'keyed',
      'keyed',
    ]);
  });

  it('fits a piece right at its own socket, the right way round', () => {
    expect(fitVerdict(supply, { socket: 'supply', own: 'supply', relativeYaw: 0 })).toEqual({
      ok: true,
      mistake: null,
      quarter: 0,
    });
    // Off by less than 45° (the wheel's 15° steps): it settles square, right.
    expect(fitVerdict(supply, { socket: 'supply', own: 'supply', relativeYaw: 30 * DEG }).ok).toBe(
      true,
    );
  });

  it('fits it WRONG the wrong way round when it stands any way', () => {
    expect(fitVerdict(supply, { socket: 'supply', own: 'supply', relativeYaw: Math.PI })).toEqual({
      ok: true,
      mistake: 'turned',
      quarter: 2,
    });
  });

  it('fits it WRONG at another socket it physically goes on, whatever its heading', () => {
    expect(fitVerdict(supply, { socket: 'leads', own: 'supply', relativeYaw: 0 })).toEqual({
      ok: true,
      mistake: 'socket',
      quarter: 0,
    });
    expect(fitVerdict(supply, { socket: 'leads', own: 'supply', relativeYaw: Math.PI })).toEqual({
      ok: true,
      mistake: 'socket',
      quarter: 2,
    });
  });

  it('refuses a socket it does not go on, with the reason', () => {
    expect(fitVerdict(supply, { socket: 'board', own: 'supply', relativeYaw: 0 })).toEqual({
      ok: false,
      why: 'socket',
    });
  });

  it('refuses a reversible piece across, takes it half a turn off as wrong', () => {
    const board = fit({ orient: 'reversible' });
    const at = (deg: number) =>
      fitVerdict(board, { socket: 'b', own: 'b', relativeYaw: deg * DEG });
    expect(at(0)).toEqual({ ok: true, mistake: null, quarter: 0 });
    expect(at(90)).toEqual({ ok: false, why: 'across' });
    expect(at(-90)).toEqual({ ok: false, why: 'across' });
    expect(at(180)).toEqual({ ok: true, mistake: 'turned', quarter: 2 });
  });

  it('refuses a keyed piece any way but its own', () => {
    const plug = fit({ orient: 'keyed' });
    expect(fitVerdict(plug, { socket: 'p', own: 'p', relativeYaw: 0 }).ok).toBe(true);
    expect(fitVerdict(plug, { socket: 'p', own: 'p', relativeYaw: Math.PI })).toEqual({
      ok: false,
      why: 'keyed',
    });
  });

  it('measures the heading from the step’s own right heading (yaw)', () => {
    const turned = fit({ orient: 'free', yaw: 90 });
    expect(fitVerdict(turned, { socket: 's', own: 's', relativeYaw: 90 * DEG })).toEqual({
      ok: true,
      mistake: null,
      quarter: 0,
    });
    expect(fitVerdict(turned, { socket: 's', own: 's', relativeYaw: 0 })).toEqual({
      ok: true,
      mistake: 'turned',
      quarter: 3,
    });
  });

  it('lists the finishing actions still to do, in order', () => {
    expect(nextFinish(supply, 0)?.id).toBe('red');
    expect(nextFinish(supply, 1)?.id).toBe('black');
    expect(nextFinish(supply, 2)).toBeNull();
    expect(finishLeft(supply, 0)).toBe(2);
    expect(finishLeft(supply, 1)).toBe(1);
    expect(finishLeft(supply, 5)).toBe(0);
    // A piece with nothing to finish, or no fit data (the other experiments): finished as fitted.
    expect(nextFinish(fit(), 0)).toBeNull();
    expect(nextFinish(undefined, 0)).toBeNull();
    expect(finishLeft(undefined, 0)).toBe(0);
  });

  it('wraps a heading difference into (−π, π]', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(-Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle((-3 * Math.PI) / 2)).toBeCloseTo(Math.PI / 2);
    expect(wrapAngle(0.25)).toBe(0.25);
  });
});

describe('the fit API, Phase N8b', () => {
  it('a symmetric piece is right either way along, refused across', () => {
    expect([0, 1, 2, 3].map((q) => orientVerdict('symmetric', q))).toEqual([
      'right',
      'across',
      'right',
      'across',
    ]);
    const gate = fit({ orient: 'symmetric' });
    const at = (deg: number) => fitVerdict(gate, { socket: 'g', own: 'g', relativeYaw: deg * DEG });
    expect(at(180)).toEqual({ ok: true, mistake: null, quarter: 2 });
    expect(at(-90)).toEqual({ ok: false, why: 'across' });
  });
});
