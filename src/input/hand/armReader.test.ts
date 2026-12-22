import { describe, expect, it, vi } from 'vitest';
import { createArmReader } from './armReader';
import { makePoseFrame } from './testing';

const broken = () => {
  throw new Error('no arm');
};

describe('createArmReader', () => {
  it('reads the arm with every frame for the recording page', () => {
    const arm = createArmReader(1);
    const [a, b] = [makePoseFrame(), makePoseFrame()];
    const late = vi.fn(() => a);
    expect(arm.before(() => a)).toBe(a);
    arm.after(late);
    expect(arm.before(() => b)).toBe(b);
    expect(late).not.toHaveBeenCalled();
    expect(() => arm.before(broken)).toThrow('no arm');
  });

  it('reads it after the answer of every n-th frame for the lessons', () => {
    const arm = createArmReader(4);
    const pose = makePoseFrame();
    const read = vi.fn(() => pose);
    const answers = Array.from({ length: 9 }, () => {
      const answer = arm.before(read);
      arm.after(read);
      return answer;
    });
    expect(answers).toEqual([null, ...Array.from({ length: 8 }, () => pose)]);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('a failed late reading drops the old arm and fails the next frames until it works again', () => {
    const arm = createArmReader(1 + 1);
    const pose = makePoseFrame();
    arm.before(() => pose);
    arm.after(() => pose);
    arm.before(() => pose);
    arm.after(() => pose);
    expect(arm.before(() => pose)).toBe(pose);
    expect(() => {
      arm.after(broken);
    }).not.toThrow();
    for (let i = 0; i < 5; i++) expect(() => arm.before(broken)).toThrow('no arm');
    expect(arm.before(() => pose)).toBe(pose);
  });
});
