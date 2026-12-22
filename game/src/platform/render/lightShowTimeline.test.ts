import { describe, expect, it } from 'vitest';
import {
  lightShare,
  nearestRow,
  outlineStart,
  ROW_SHARE,
  rowTimes,
  SHOW,
  showBeats,
  showCut,
  showHold,
  showStage,
  stageAt,
  type ShowWatch,
} from './lightShowTimeline';

// The show has one timeline (no shorter or reduced one): what is checked here holds at High.
describe('the lights-on show (High)', () => {
  it('fits in 9 s, its beats in order: scan, outlines, floor, ceiling rows, ramp, end', () => {
    expect(SHOW.end).toBeLessThanOrEqual(9);
    expect(SHOW.scanAt).toBeLessThan(SHOW.dark); // the scan leads the first line
    expect(SHOW.dark + SHOW.spread + SHOW.trace).toBeLessThanOrEqual(SHOW.ceilingAt);
    expect(SHOW.floorAt).toBeGreaterThan(SHOW.dark);
    expect(SHOW.floorAt + SHOW.floorFor).toBeLessThanOrEqual(SHOW.ceilingAt + SHOW.ceilingFor);
    expect(SHOW.ceilingAt + SHOW.ceilingFor + SHOW.flicker).toBeLessThanOrEqual(SHOW.rampAt);
    expect(SHOW.rampAt + SHOW.rampFor).toBeLessThan(SHOW.end);
    expect(SHOW.dustAt).toBeLessThan(SHOW.rampAt);
  });

  it('runs the outlines nearest first, the door frame after the dark', () => {
    expect(outlineStart(0, 8)).toBe(SHOW.dark);
    expect(outlineStart(2, 8)).toBeLessThan(outlineStart(5, 8));
    expect(outlineStart(8, 8)).toBeCloseTo(SHOW.dark + SHOW.spread);
    expect(outlineStart(3, 0)).toBe(SHOW.dark); // one object at the door
  });

  it('switches the ceiling on by rows from the door wall', () => {
    const times = rowTimes([4.1, 1.2, 1.4, 6.9, 4.0]);
    expect(times[1]).toBe(SHOW.ceilingAt);
    expect(times[2]).toBe(SHOW.ceilingAt); // within a row's gap: the same row
    expect(times[0]).toBe(times[4]);
    expect(times[0]).toBeGreaterThan(SHOW.ceilingAt);
    expect(times[3]).toBeCloseTo(SHOW.ceilingAt + SHOW.ceilingFor);
    expect(rowTimes([2])).toEqual([SHOW.ceilingAt]);
    // A light takes the row of the fixture it hangs nearest.
    expect(nearestRow(6.5, [4.1, 1.2, 6.9], [5, 4.3, 5.5])).toBe(5.5);
    expect(nearestRow(3, [], [])).toBe(SHOW.ceilingAt);
  });

  it("lights each row's lights after its strike, then the whole room to exactly its own", () => {
    const row = SHOW.ceilingAt + 0.6;
    expect(lightShare(0, row)).toBe(0);
    expect(lightShare(row + SHOW.flicker - 0.01, row)).toBe(0); // dark through the flicker
    expect(lightShare(row + SHOW.flicker + SHOW.rowRise, row)).toBeCloseTo(ROW_SHARE);
    expect(lightShare(SHOW.rampAt + SHOW.rampFor / 2, row)).toBeGreaterThan(ROW_SHARE);
    expect(lightShare(SHOW.rampAt + SHOW.rampFor, row)).toBe(1);
    expect(lightShare(SHOW.end, row)).toBe(1);
  });

  it('sounds the hum first, a tick per loop (close ones merged, a few at most), a clunk per row', () => {
    const at = [0, 0, 0] as const;
    const loops = [1, 1.02, 1.5, ...Array.from({ length: 40 }, (_, i) => 2 + i * 0.1)].map((t) => ({
      t,
      at,
    }));
    const rows = [4.3, 4.3, 4.9, 5.5].map((t) => ({ t, at }));
    const beats = showBeats(at, loops, rows);
    expect(beats[0]?.sound).toBe('hum');
    expect(beats.map((b) => b.t)).toEqual([...beats.map((b) => b.t)].sort((a, b) => a - b));
    const ticks = beats.filter((b) => b.sound === 'tick');
    expect(ticks.length).toBeLessThanOrEqual(16);
    expect(ticks.map((b) => b.t).slice(0, 2)).toEqual([1, 1.5]);
    expect(beats.filter((b) => b.sound === 'clunk').map((b) => b.t)).toEqual([4.3, 4.9, 5.5]);
  });

  it('sweeps the scan once from the door wall, the room dark until the ramp', () => {
    const s = showStage();
    stageAt(0, s);
    expect(s).toMatchObject({ glow: 1, wave: 0, light: 0, scan: 0, dust: 0, lit: false });
    expect(s.scanGlow).toBe(0);
    stageAt(SHOW.scanAt + SHOW.scanFor / 2, s);
    expect(s.scan).toBeCloseTo(0.5);
    expect(s.scanGlow).toBe(1);
    stageAt(SHOW.scanAt + SHOW.scanFor + 0.01, s);
    expect(s.scan).toBe(1);
    expect(s.scanGlow).toBe(0);
    stageAt(SHOW.floorAt + SHOW.floorFor / 2, s);
    expect(s.wave).toBeCloseTo(0.5);
    expect(s.light).toBe(0);
    stageAt(SHOW.rampAt + SHOW.rampFor / 2, s);
    expect(s.lit).toBe(true);
    expect(s.light).toBeCloseTo(0.5);
    expect(s.dust).toBeGreaterThan(0);
    expect(s.glow).toBeGreaterThan(0);
    expect(s.glow).toBeLessThan(1);
  });

  it('ends on exactly the lit room: no LED, scan or dust left', () => {
    const s = showStage();
    for (const t of [SHOW.end, SHOW.end + 5]) {
      stageAt(t, s);
      expect(s).toEqual({
        glow: 0,
        scan: 1,
        scanGlow: 0,
        wave: 1,
        light: 1,
        dust: 0,
        lit: true,
        done: true,
      });
    }
    expect(stageAt(SHOW.end - 0.01, showStage()).done).toBe(false);
  });

  it('never jumps: each amount moves little in a frame', () => {
    const a = showStage();
    const b = showStage();
    for (let t = 0; t < SHOW.end; t += 1 / 60) {
      stageAt(t, a);
      stageAt(t + 1 / 60, b);
      for (const key of ['light', 'glow', 'wave', 'scan', 'dust'] as const) {
        expect(Math.abs(b[key] - a[key])).toBeLessThan(0.03);
      }
      for (const row of [SHOW.ceilingAt, SHOW.ceilingAt + SHOW.ceilingFor]) {
        expect(Math.abs(lightShare(t + 1 / 60, row) - lightShare(t, row))).toBeLessThan(0.03);
      }
    }
  });
});

describe('the show held or cut short (owner, N11 2026-12-14)', () => {
  const going: ShowWatch = {
    playing: true,
    paused: false,
    hidden: false,
    peerInRoom: false,
    switchedOff: false,
    doorShut: false,
    playerInRoom: false,
    supported: true,
  };

  it('goes on while nothing holds or cuts it', () => {
    expect(showCut(going)).toBe(false);
    expect(showHold(going)).toBe(false);
    expect(showCut({ ...going, playerInRoom: true })).toBe(false);
    expect(showHold({ ...going, playerInRoom: true })).toBe(false);
  });

  it('holds without cutting when paused or when the tab is hidden', () => {
    expect(showCut({ ...going, paused: true })).toBe(false);
    expect(showHold({ ...going, paused: true })).toBe(true);
    expect(showCut({ ...going, hidden: true })).toBe(false);
    expect(showHold({ ...going, hidden: true })).toBe(true);
    expect(showCut({ ...going, paused: true, hidden: true })).toBe(false);
    expect(showHold({ ...going, paused: true, hidden: true })).toBe(true);
  });

  // `supported` false: a preset without the show (Medium, Low) or WebGPU (2026-12-13: High has it).
  it('is cut by leaving play, a LAN peer in the room, its switch, or a quality change', () => {
    expect(showCut({ ...going, playing: false })).toBe(true);
    expect(showCut({ ...going, playing: false, paused: true })).toBe(true);
    expect(showCut({ ...going, peerInRoom: true })).toBe(true);
    expect(showCut({ ...going, switchedOff: true })).toBe(true);
    expect(showCut({ ...going, supported: false })).toBe(true);
  });

  it('is cut by its door shutting with the player outside, not behind a player who walked in', () => {
    expect(showCut({ ...going, doorShut: true })).toBe(true);
    expect(showCut({ ...going, doorShut: true, playerInRoom: true })).toBe(false);
  });
});
