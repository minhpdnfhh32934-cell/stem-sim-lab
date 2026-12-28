import { describe, expect, it } from 'vitest';
import { touchOffers, type TouchAction } from './touchOffers';

// Option 2C (Phú, 2026-11-30): each coming-and-going touch button only while it can act.

interface Setup {
  held?: {
    throwable?: boolean;
    inventory?: boolean;
    container?: { pour?: object };
    tablet?: boolean;
  };
  focus?: { primary?: boolean; secondary?: boolean; click?: boolean };
  phone?: { out?: boolean; ringing?: boolean; selected?: boolean };
  slot?: boolean;
  paper?: { chosen?: boolean; open?: boolean };
  talking?: boolean;
  resting?: boolean;
  washing?: boolean;
}

function offers(s: Setup = {}): TouchAction[] {
  const action = { id: 'a', label: 'A' };
  const held = s.held
    ? {
        item: {
          physical: { throwable: s.held.throwable ?? false },
          inventory: s.held.inventory ? { limit: 1 } : undefined,
          container: s.held.container,
        },
      }
    : null;
  const game = {
    interaction: {
      heldEntity: held,
      focused: s.focus ? { id: 'lab/door' } : null,
      primaryAction: () => (s.focus?.primary ? action : null),
      secondaryAction: () => (s.focus?.secondary ? action : null),
      clickAction: () => (s.focus?.click ? action : null),
    },
    phone: {
      out: s.phone?.out ?? false,
      selected: s.phone?.selected ?? false,
      call: { state: s.phone?.ringing ? 'ringing' : 'idle' },
    },
    tablet: { holding: s.held?.tablet ? held : null },
    papers: { chosen: s.paper?.chosen ? { number: 1, marked: false } : null },
    procedures: { running: s.washing ? {} : null },
    inventory: { selected: 0, at: () => (s.slot || s.phone?.selected ? { slot: 0 } : null) },
    state: {
      player: { rest: s.resting ? { kind: 'sit' } : null },
      session: {
        conversation: s.talking ? 'teacher' : null,
        paper: s.paper?.open ? 'p1' : null,
      },
    },
  };
  const out = touchOffers(game as unknown as Parameters<typeof touchOffers>[0], new Set());
  return [...out].sort();
}

describe('touch buttons shown only while they can act', () => {
  it('nothing aimed at, nothing held: none', () => {
    expect(offers()).toEqual([]);
  });

  it('none while the character does the steps of a run (one press washes the hands)', () => {
    expect(
      offers({ washing: true, slot: true, focus: { primary: true, secondary: true } }),
    ).toEqual([]);
  });

  it('aimed at a door: Use; More and Throw only with a second or a click action', () => {
    expect(offers({ focus: { primary: true } })).toEqual(['interact']);
    expect(offers({ focus: { primary: true, secondary: true } })).toEqual([
      'interact',
      'secondary',
    ]);
    // A part dragged on touch is the ⤴ button held: a click-only action, no E.
    expect(offers({ focus: { click: true } })).toEqual(['throw']);
    // Aimed at something with nothing to do: nothing.
    expect(offers({ focus: {} })).toEqual([]);
  });

  it('holding: Use (set down) always; Throw, Put away, Pour, Closer as the item allows', () => {
    expect(offers({ held: {} })).toEqual(['interact']);
    expect(offers({ held: { throwable: true, inventory: true } })).toEqual([
      'interact',
      'stow',
      'throw',
    ]);
    expect(offers({ held: { container: { pour: {} } } })).toEqual(['inspect', 'interact', 'pour']);
    expect(offers({ held: { container: {} } })).toEqual(['inspect', 'interact']);
    // The focus's own actions are the empty hands'; held, E uses it on what takes it, and G offers
    // a second held action (e.g. Assemble) when primary and secondary are both offered.
    expect(offers({ held: {}, focus: { secondary: true, click: true } })).toEqual(['interact']);
    expect(offers({ held: {}, focus: { primary: true, secondary: true } })).toEqual([
      'interact',
      'secondary',
    ]);
  });

  it('the phone out: Call, Delete while idle, Put away', () => {
    expect(offers({ phone: { out: true } })).toEqual(['interact', 'secondary', 'stow']);
    expect(offers({ phone: { out: true, ringing: true } })).toEqual(['interact', 'stow']);
  });

  it('Q takes out what the selected slot holds; a chosen paper is held up with E', () => {
    expect(offers({ slot: true })).toEqual(['stow']);
    expect(offers({ phone: { selected: true } })).toEqual(['stow']);
    expect(offers({ slot: true, paper: { chosen: true } })).toEqual(['interact']);
    expect(offers({ paper: { chosen: true, open: true } })).toEqual([]);
  });

  it('talking, E goes on with the conversation; sitting, E gets up', () => {
    expect(offers({ talking: true })).toEqual(['interact']);
    expect(offers({ resting: true })).toEqual(['interact']);
  });

  it('a held lab tablet: Use opens it, More sets it down — unless the aim takes it', () => {
    expect(offers({ held: { tablet: true, inventory: true } })).toEqual([
      'interact',
      'secondary',
      'stow',
    ]);
    expect(offers({ held: { tablet: true }, focus: { primary: true } })).toEqual(['interact']);
    expect(offers({ held: {} })).toEqual(['interact']);
  });
});
