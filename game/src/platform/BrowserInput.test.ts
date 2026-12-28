import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Game } from '../game/Game';
import { InputState } from '../gameplay/player/InputState';
import { BrowserInput } from './BrowserInput';
import { HandCursor } from './handCursor';
import type { HandPlay } from './net/simlabHost';

type Told = (event: { type: string; button: number; isTrusted: boolean }) => void;

/** A page with one button over the world, whose mouse the world has captured. */
function setup() {
  const heard = new Map<string, Told[]>();
  const page = (type: string, button: number, isTrusted: boolean) => {
    for (const told of heard.get(type) ?? []) told({ type, button, isTrusted });
  };
  const target = {
    addEventListener: (type: string, told: Told) =>
      heard.set(type, [...(heard.get(type) ?? []), told]),
    removeEventListener: () => undefined,
  };
  const surface = {
    addEventListener: () => undefined,
    contains: () => false,
  } as unknown as HTMLElement;
  // What the hand's pointer sends bubbles up to the page, and is not trusted (a real browser's rule).
  const button = {
    parentElement: null,
    scrollHeight: 0,
    clientHeight: 0,
    contains: () => true,
    closest: () => null,
    dispatchEvent: (event: Event) => {
      page(event.type, 0, event.isTrusted);
      return true;
    },
  };
  const mark = {
    style: {},
    classList: { toggle: () => undefined },
    setAttribute: () => undefined,
    remove: () => undefined,
  };
  vi.stubGlobal('window', { ...target, innerWidth: 1000, innerHeight: 500 });
  vi.stubGlobal('document', {
    ...target,
    hidden: false,
    pointerLockElement: surface,
    createElement: () => mark,
    elementFromPoint: () => button,
  });
  vi.stubGlobal('MouseEvent', Event);
  vi.stubGlobal('PointerEvent', Event);
  const session = { phase: 'playing', paused: false };
  const input = new InputState();
  const game = {
    input,
    state: { session },
    config: { input: { bindings: { throw: ['Mouse0'] } } },
  } as unknown as Game;
  new BrowserInput(surface, game).init();
  const hand = { panel: true, cursor: null as HandPlay['cursor'] };
  const cursor = new HandCursor(
    { append: () => undefined } as unknown as HTMLElement,
    game,
    surface,
    () => hand.panel,
    () => hand.cursor && ({ cursor: hand.cursor } as HandPlay),
  );
  const frame = (at: Partial<NonNullable<HandPlay['cursor']>> | null) => {
    hand.cursor = at && { x: 0.5, y: 0.5, pressed: false, revision: 1, ...at };
    cursor.update();
  };
  const mouse = (type: 'mousedown' | 'mouseup') => page(type, 0, true);
  return { input, session, hand, frame, mouse };
}

describe('the mouse buttons of the world', () => {
  let page: ReturnType<typeof setup>;
  beforeEach(() => {
    page = setup();
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['opened', () => page.frame({})],
    ['lost, or the camera off', () => page.frame(null)],
    ['another hand or person', () => page.frame({ pressed: true, revision: 2 })],
    [
      'the panel closed',
      () => {
        page.hand.panel = false;
        page.frame({ pressed: true });
      },
    ],
    [
      'the game paused',
      () => {
        page.session.paused = true;
        page.frame({ pressed: true });
      },
    ],
  ])('are not touched by a hand that presses a button of a panel: %s', (_, end) => {
    page.frame({});
    page.frame({ pressed: true });
    expect(page.input.wasPressed('throw')).toBe(false);
    end();
    expect(page.input.isHeld('throw')).toBe(false);
  });

  it('are the mouse’s, also while a hand presses beside it', () => {
    page.mouse('mousedown');
    expect(page.input.isHeld('throw')).toBe(true);
    page.frame({});
    page.frame({ pressed: true });
    page.frame({});
    expect(page.input.isHeld('throw')).toBe(true);
    page.mouse('mouseup');
    expect(page.input.isHeld('throw')).toBe(false);
  });
});
