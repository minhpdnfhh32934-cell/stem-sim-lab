import { describe, expect, it } from 'vitest';
import { deviceFor, deviceKind, type DeviceFacts } from './device';

const desktop: DeviceFacts = {
  coarse: false,
  hover: true,
  touchPoints: 0,
  shortSide: 1080,
  mobile: false,
};

describe('deviceKind', () => {
  it('a computer: mouse and keyboard, a touch-screen laptop too', () => {
    expect(deviceKind(desktop)).toBe('computer');
    expect(deviceKind({ ...desktop, touchPoints: 10 })).toBe('computer'); // the mouse is its pointer
  });

  it('a phone and a tablet by the screen’s shorter side', () => {
    const phone = { coarse: true, hover: false, touchPoints: 5, shortSide: 393, mobile: true };
    expect(deviceKind(phone)).toBe('phone');
    expect(deviceKind({ ...phone, shortSide: 820 })).toBe('tablet');
  });

  it('an iPad that says it is a Mac: its finger pointer makes it a tablet', () => {
    expect(
      deviceKind({ coarse: true, hover: false, touchPoints: 5, shortSide: 1024, mobile: false }),
    ).toBe('tablet');
  });

  it('a mobile browser without a touch screen is a computer (nothing to tap)', () => {
    expect(deviceKind({ ...desktop, mobile: true })).toBe('computer');
  });
});

describe('deviceFor (the mode chosen in Settings)', () => {
  const phone = { coarse: true, hover: false, touchPoints: 5, shortSide: 393, mobile: true };

  it('auto: as found', () => {
    expect(deviceFor('auto', desktop)).toBe('computer');
    expect(deviceFor('auto', phone)).toBe('phone');
  });

  it('computer on a phone: no touch buttons', () => {
    expect(deviceFor('computer', phone)).toBe('computer');
  });

  it('mobile on a computer: the touch buttons, sized by the screen', () => {
    expect(deviceFor('mobile', desktop)).toBe('tablet');
    expect(deviceFor('mobile', { ...desktop, shortSide: 400 })).toBe('phone');
  });
});
