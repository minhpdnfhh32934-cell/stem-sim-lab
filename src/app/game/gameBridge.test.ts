import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePlatformStore } from '@/app/android/platform';

const logged: string[] = [];
vi.mock('@/safety/safetyStore', () => ({
  logIncident: (kind: string) => {
    logged.push(kind);
  },
}));

const { installGameBridge, simlabRooms } = await import('./gameBridge');
const { gameHand } = await import('./gameHand');

afterEach(() => {
  logged.length = 0;
});

describe("the game's LAN chat goes through SimLab's checks (#339)", () => {
  it('a line with personal details is not sent; the log keeps its kind only', () => {
    expect(simlabRooms.check('Mình làm thí nghiệm rơi tự do nhé')).toBe('ok');
    expect(simlabRooms.check('Số điện thoại của mình là 0912345678')).toBe('personalData');
    expect(logged).toEqual(['inputPersonalData']);
  });

  it('a crisis line says so: the game answers it with the hotlines', () => {
    expect(simlabRooms.check('em muốn chết')).toBe('crisis');
    expect(simlabRooms.check('gửi mình phim sex')).toBe('unsafe');
    expect(logged).toEqual(['inputCrisis', 'inputUnsafe']);
  });

  it("another player's line with contact details is hidden", () => {
    expect(simlabRooms.safe('Đo lại góc ném đi')).toBe(true);
    expect(simlabRooms.safe('gọi mình 0912345678')).toBe(false);
    expect(logged).toEqual(['outputUnsafe']);
  });

  it('"Báo cáo" logs a report; the bridge is on the window only while the game is open', () => {
    simlabRooms.report();
    expect(logged).toEqual(['userReport']);
    const w = window as unknown as { simlabRooms?: unknown };
    const uninstall = installGameBridge();
    expect(w.simlabRooms).toBe(simlabRooms);
    uninstall();
    expect(w.simlabRooms).toBeUndefined();
  });
});

describe('hand control of the game', () => {
  it('a phone never gets it (Q5), whatever told SimLab that it is one', () => {
    const w = window as unknown as { simlabGame?: { hand: unknown } };
    const uninstall = installGameBridge();
    expect(w.simlabGame?.hand).toBeTruthy();
    usePlatformStore.setState({ android: true });
    expect(w.simlabGame?.hand).toBeNull();
    usePlatformStore.setState({ android: false });
    uninstall();
  });

  it('a game that is closed is not asked any more which world it shows', () => {
    const watch = vi.spyOn(gameHand, 'watch');
    const uninstall = installGameBridge();
    expect(watch).not.toHaveBeenCalled();
    uninstall();
    expect(watch.mock.calls).toEqual([[null]]);
  });
});

describe("the game's motion", () => {
  it("follows SimLab's own setting, read when the game asks", () => {
    const w = window as unknown as { simlabGame?: { stillMotion: () => boolean } };
    const uninstall = installGameBridge();
    document.documentElement.dataset.motion = 'reduce';
    expect(w.simlabGame?.stillMotion()).toBe(true);
    document.documentElement.dataset.motion = 'full';
    expect(w.simlabGame?.stillMotion()).toBe(false);
    delete document.documentElement.dataset.motion;
    uninstall();
  });
});

describe('the game learns it is in the Android copy from SimLab (#402)', () => {
  it('the flag follows the Android mark on <html>; the desktop copy keeps the trailer', () => {
    const w = window as unknown as { simlabGame?: { android: boolean } };
    const uninstall = installGameBridge();
    expect(w.simlabGame?.android).toBe(false);
    document.documentElement.dataset.platform = 'android';
    expect(w.simlabGame?.android).toBe(true);
    delete document.documentElement.dataset.platform;
    uninstall();
    expect(w.simlabGame).toBeUndefined();
  });
});
