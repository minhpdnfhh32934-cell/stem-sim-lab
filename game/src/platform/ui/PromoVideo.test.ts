import { describe, expect, it } from 'vitest';
import { formatTime, keyCommand } from './PromoVideo';

describe('the trailer player', () => {
  it('writes times as YouTube does', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(65.9)).toBe('1:05');
    expect(formatTime(180)).toBe('3:00');
    expect(formatTime(3725)).toBe('1:02:05');
    expect(formatTime(Number.NaN)).toBe('0:00'); // not loaded yet
  });

  it('takes YouTube’s keys', () => {
    expect(keyCommand(' ')).toEqual({ kind: 'toggle' });
    expect(keyCommand('K')).toEqual({ kind: 'toggle' });
    expect(keyCommand('ArrowLeft')).toEqual({ kind: 'skip', by: -5 });
    expect(keyCommand('ArrowRight')).toEqual({ kind: 'skip', by: 5 });
    expect(keyCommand('j')).toEqual({ kind: 'skip', by: -10 });
    expect(keyCommand('l')).toEqual({ kind: 'skip', by: 10 });
    expect(keyCommand('7')).toEqual({ kind: 'jump', fraction: 0.7 });
    expect(keyCommand('End')).toEqual({ kind: 'jump', fraction: 1 });
    expect(keyCommand('m')).toEqual({ kind: 'mute' });
    expect(keyCommand('f')).toEqual({ kind: 'fullscreen' });
    expect(keyCommand('Escape')).toBeNull(); // the dialog's own: it closes
    expect(keyCommand('Enter')).toBeNull();
  });
});
