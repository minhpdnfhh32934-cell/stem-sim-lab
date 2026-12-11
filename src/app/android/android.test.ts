import { act, render, renderHook, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameDialog } from '@/app/game/GameDialog';
import { closeGame, openGame, useGameStore } from '@/app/game/gameStore';
import { useLayoutStore } from '@/app/layout/layoutStore';
import { useNavigationStore } from '@/app/navigationStore';
import { useModuleStore } from '@/modules/moduleStore';

const app = vi.hoisted(() => ({
  handler: null as null | (() => void),
  unregister: vi.fn(() => Promise.resolve()),
  exit: vi.fn(() => Promise.resolve()),
  channel: 'android',
  native: true,
}));
vi.mock('@tauri-apps/api/app', () => ({
  exit: app.exit,
  onBackButtonPress: (h: () => void) => {
    app.handler = h;
    return Promise.resolve({ unregister: app.unregister });
  },
}));
vi.mock('@/app/tauri', () => ({
  getAppInfo: () =>
    Promise.resolve(app.native ? { channel: app.channel, native: true } : { native: false }),
}));

const { goBack, useAndroid } = await import('./android');
const { isAndroid, usePlatformStore } = await import('./platform');

beforeEach(() => {
  useNavigationStore.setState({ screen: 'lab', previousScreen: null });
  useLayoutStore.setState({ compactPanel: null, presentation: false });
  useModuleStore.setState({ active: null, loading: false, error: null });
});
afterEach(() => {
  document.body.innerHTML = '';
  delete document.documentElement.dataset.platform;
  usePlatformStore.setState({ android: false });
  app.native = true;
  app.handler = null;
  vi.clearAllMocks();
});

describe('goBack (Android Back button)', () => {
  it('closes the top dialog first, as Esc does', () => {
    document.body.innerHTML = '<dialog id="a"></dialog><dialog id="b"></dialog>';
    const [a, b] = document.querySelectorAll('dialog');
    a?.showModal();
    b?.showModal();
    expect(goBack()).toBe(true);
    expect(b?.open).toBe(false);
    expect(a?.open).toBe(true);
    expect(useNavigationStore.getState().screen).toBe('lab');
  });

  it('leaves a dialog that refuses to close open (the age question)', () => {
    document.body.innerHTML = '<dialog></dialog>';
    const d = document.querySelector('dialog');
    d?.showModal();
    d?.addEventListener('cancel', (e) => {
      e.preventDefault();
    });
    expect(goBack()).toBe(true);
    expect(d?.open).toBe(true);
  });

  it('presses the last close button marked for Back (tour, chat)', () => {
    document.body.innerHTML = '<button data-back-close></button><button data-back-close></button>';
    const [first, last] = document.querySelectorAll('button');
    const clicks: string[] = [];
    first?.addEventListener('click', () => clicks.push('first'));
    last?.addEventListener('click', () => clicks.push('last'));
    expect(goBack()).toBe(true);
    expect(clicks).toEqual(['last']);
  });

  it('closes a drawer, then presentation mode', () => {
    useLayoutStore.setState({ compactPanel: 'inspector', presentation: true });
    expect(goBack()).toBe(true);
    expect(useLayoutStore.getState().compactPanel).toBeNull();
    expect(useLayoutStore.getState().presentation).toBe(true);
    expect(goBack()).toBe(true);
    expect(useLayoutStore.getState().presentation).toBe(false);
  });

  it('goes one screen back: topic, lab home, launch page, then nothing', () => {
    // A topic that failed to open still counts as open: Back leaves it for the lab home.
    useModuleStore.setState({ error: 'boom' });
    expect(goBack()).toBe(true);
    expect(useModuleStore.getState().error).toBeNull();
    expect(useNavigationStore.getState().screen).toBe('lab');
    expect(goBack()).toBe(true);
    expect(useNavigationStore.getState().screen).toBe('home');
    expect(goBack()).toBe(false);
  });

  it('leaves AI Teacher for the screen it came from, and Science Studio for the lab', () => {
    useNavigationStore.setState({ screen: 'teacher', previousScreen: 'lab' });
    expect(goBack()).toBe(true);
    expect(useNavigationStore.getState().screen).toBe('lab');
    useNavigationStore.setState({ screen: 'studio' });
    expect(goBack()).toBe(true);
    expect(useNavigationStore.getState().screen).toBe('lab');
  });

  it('in SimLab 3D: the game steps back first; from its main menu Back closes it (#402)', () => {
    render(createElement(GameDialog));
    act(() => {
      openGame('vi');
    });
    const frame = document.querySelector('iframe');
    const game = frame?.contentWindow as unknown as { simlabBack?: () => boolean };
    game.simlabBack = vi.fn(() => true);
    act(() => {
      expect(goBack()).toBe(true);
    });
    expect(useGameStore.getState().open).toBe(true);
    game.simlabBack = vi.fn(() => false);
    act(() => {
      expect(goBack()).toBe(true);
    });
    expect(useGameStore.getState().open).toBe(false);
    expect(useNavigationStore.getState().screen).toBe('lab'); // only the game closed
    act(() => {
      closeGame();
    });
    localStorage.removeItem('simlab.settings.language');
  });
});

describe('useAndroid', () => {
  it('on Android: marks the page and closes the app when Back has nowhere left to go', async () => {
    app.channel = 'android';
    const { unmount } = renderHook(() => {
      useAndroid();
    });
    await waitFor(() => {
      expect(app.handler).not.toBeNull();
    });
    expect(document.documentElement.dataset.platform).toBe('android');
    expect(isAndroid()).toBe(true);
    useNavigationStore.setState({ screen: 'home' });
    app.handler?.();
    expect(app.exit).toHaveBeenCalledWith(0);
    unmount();
    await waitFor(() => {
      expect(app.unregister).toHaveBeenCalled();
    });
  });

  it('on Android: marks the open keyboard and keeps the field being typed in on screen', async () => {
    app.channel = 'android';
    const full = window.innerHeight;
    const setHeight = (h: number) => {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
      window.dispatchEvent(new Event('resize'));
    };
    const { unmount } = renderHook(() => {
      useAndroid();
    });
    await waitFor(() => {
      expect(app.handler).not.toBeNull();
    });
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();
    const scroll = vi.fn();
    field.scrollIntoView = scroll;
    setHeight(full - 300);
    expect(document.documentElement.hasAttribute('data-keyboard')).toBe(true);
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
    setHeight(full);
    expect(document.documentElement.hasAttribute('data-keyboard')).toBe(false);
    unmount();
  });

  it('elsewhere: leaves the Back button and the page alone', async () => {
    app.channel = 'github';
    // The native channel wins over a user agent that guessed Android.
    usePlatformStore.setState({ android: true });
    renderHook(() => {
      useAndroid();
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(app.handler).toBeNull();
    expect(document.documentElement.dataset.platform).toBeUndefined();
    expect(isAndroid()).toBe(false);
  });

  it('a failed app_info (no channel) keeps the user agent guess', async () => {
    app.native = false;
    usePlatformStore.setState({ android: true });
    renderHook(() => {
      useAndroid();
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(isAndroid()).toBe(true);
  });
});

describe('isAndroid before app_info answers (plan #402)', () => {
  const load = async (agent: string) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent);
    vi.resetModules();
    const platform = await import('./platform');
    vi.restoreAllMocks();
    return platform.isAndroid();
  };

  it("reads the WebView's user agent", async () => {
    expect(
      await load('Mozilla/5.0 (Linux; Android 15; Pixel 8 Build/AP3A; wv) Chrome/131.0 Mobile'),
    ).toBe(true);
    expect(await load('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Edg/131.0')).toBe(
      false,
    );
  });
});
