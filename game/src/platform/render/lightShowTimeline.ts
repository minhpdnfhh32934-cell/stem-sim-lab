import { smoothstep } from '../../core/math';

/**
 * The lights-on show (owner, 2026-12-10; at High since 2026-12-13), seconds from the
 * door opening: the room held dark, a scan plane sweeps it from the door, LED outlines run round
 * its furnishings nearest first (sparks off their heads, a tick at each corner), a wave lights the
 * floor's joints, the ceiling rows strike one after another (each row's lights following its
 * panels), then the room's own light ramps up while the LEDs fade out, dust catching the light.
 * Pure timing (no three.js): lightShow.ts draws it, WorldRenderer darkens and relights the room by
 * it.
 */
export const SHOW = {
  /** The scan plane: from the door wall to the far wall. */
  scanAt: 0.1,
  scanFor: 1.4,
  /** The room held dark before the first line (the door frame). */
  dark: 0.8,
  /** The outlines start over this, by their distance from the door (the door frame at once). */
  spread: 2.0,
  /** One outline's run, from its head setting off to its loop closed. */
  trace: 1.1,
  floorAt: 2.4,
  floorFor: 2.0,
  ceilingAt: 4.3,
  ceilingFor: 1.2,
  /** A tube's starter flicker before it strikes and holds (also in lightShow.ts's shader). */
  flicker: 0.5,
  /** After a row strikes, its own lights come up to ROW_SHARE over this. */
  rowRise: 0.6,
  /** The room's own light (spots, ceiling, indirect) ramped up to full over rampFor. */
  rampAt: 6.2,
  rampFor: 1.4,
  /** The LEDs fade out from the ramp's start to `end`. */
  end: 8.6,
  /** Dust in the air: in as the light comes up, gone by the end. */
  dustAt: 5.6,
} as const;

/** A row's lights before the whole room ramps: this share of their own. */
export const ROW_SHARE = 0.4;
/** Fixtures this close along the room's depth (m) are one row. */
const ROW_GAP = 0.5;
/** Loop-closing ticks closer than this (s) are one; at most MAX_TICKS in a show. */
const TICK_GAP = 0.08;
const MAX_TICKS = 16;

/** When an outline sets off: the nearest (the door frame, 0 m) first, the farthest SHOW.spread later. */
export function outlineStart(distance: number, farthest: number): number {
  return SHOW.dark + (farthest > 0 ? (SHOW.spread * Math.min(distance, farthest)) / farthest : 0);
}

/**
 * When each ceiling fixture switches on: by rows across the room, the row nearest the door wall
 * first. `depths`: each fixture's distance from the door wall (m); fixtures within ROW_GAP of the
 * row's first are one row. Parallel to `depths`.
 */
export function rowTimes(depths: readonly number[]): number[] {
  const sorted = [...depths].sort((a, b) => a - b);
  const rows: number[] = []; // each row's nearest depth
  for (const d of sorted) {
    const last = rows[rows.length - 1];
    if (last === undefined || d - last > ROW_GAP) rows.push(d);
  }
  const step = rows.length > 1 ? SHOW.ceilingFor / (rows.length - 1) : 0;
  return depths.map((d) => {
    let row = 0;
    while (row + 1 < rows.length && d >= (rows[row + 1] ?? Infinity)) row++;
    return SHOW.ceilingAt + row * step;
  });
}

/** The row time of the fixture nearest `depth` (a room light under its fixture); none: the first row's. */
export function nearestRow(
  depth: number,
  depths: readonly number[],
  times: readonly number[],
): number {
  let best: number = SHOW.ceilingAt;
  let near = Infinity;
  depths.forEach((d, i) => {
    if (Math.abs(d - depth) < near) [near, best] = [Math.abs(d - depth), times[i] ?? best];
  });
  return best;
}

/**
 * A room light's share of its own intensity at `t` when its row strikes at `rowT`: dark, then up
 * to ROW_SHARE once the row has struck, then with the whole room to exactly 1 at the ramp's end.
 */
export function lightShare(t: number, rowT: number): number {
  const ramp = smoothstep((t - SHOW.rampAt) / SHOW.rampFor);
  if (ramp >= 1) return 1;
  const row = ROW_SHARE * smoothstep((t - rowT - SHOW.flicker) / SHOW.rowRise);
  return row + (1 - row) * ramp;
}

/** A sound of the show: the hum as it begins, a tick as a loop closes, a clunk as a row strikes. */
export interface ShowBeat {
  t: number;
  sound: 'hum' | 'tick' | 'clunk';
  at: readonly [number, number, number];
}

/**
 * The show's sounds in time order: the hum at 0 (where `hum` is), one tick per loop closed
 * (`loops`; ticks within TICK_GAP are one, MAX_TICKS at most), one clunk per row (`rows`, one per
 * distinct time).
 */
export function showBeats(
  hum: ShowBeat['at'],
  loops: readonly { t: number; at: ShowBeat['at'] }[],
  rows: readonly { t: number; at: ShowBeat['at'] }[],
): ShowBeat[] {
  const beats: ShowBeat[] = [{ t: 0, sound: 'hum', at: hum }];
  let last = -Infinity;
  let ticks = 0;
  for (const loop of [...loops].sort((a, b) => a.t - b.t)) {
    if (loop.t - last < TICK_GAP || ticks >= MAX_TICKS) continue;
    beats.push({ t: loop.t, sound: 'tick', at: loop.at });
    last = loop.t;
    ticks++;
  }
  const struck = new Set<number>();
  for (const row of rows) {
    if (struck.has(row.t)) continue;
    struck.add(row.t);
    beats.push({ t: row.t, sound: 'clunk', at: row.at });
  }
  return beats.sort((a, b) => a.t - b.t);
}

/** Where the show is at a moment (filled in place: no allocation per frame). */
export interface ShowStage {
  /** The LEDs' brightness (outlines, floor joints, tubes' overlay): 1, then fading to 0 in the ramp. */
  glow: number;
  /** How far the scan plane has gone (0 the door wall, 1 the far wall). */
  scan: number;
  /** The scan line's own brightness: up as it sets off, out at the far wall. */
  scanGlow: number;
  /** How far the floor's wave has run (0–1 of the room's farthest corner from the door). */
  wave: number;
  /** The room's own light (ceiling glow, indirect light): 0 dark, 1 as normal. */
  light: number;
  /** The dust's brightness: 0, up as the light comes, 0 again by the end. */
  dust: number;
  /** Whether the room's own lights are back in (the ramp has begun). */
  lit: boolean;
  done: boolean;
}

export const showStage = (): ShowStage => ({
  glow: 1,
  scan: 0,
  scanGlow: 0,
  wave: 0,
  light: 0,
  dust: 0,
  lit: false,
  done: false,
});

/** `out` at `t` s into the show (eased throughout); from SHOW.end exactly the lit room. */
export function stageAt(t: number, out: ShowStage): ShowStage {
  out.done = t >= SHOW.end;
  out.light = smoothstep((t - SHOW.rampAt) / SHOW.rampFor);
  out.lit = t >= SHOW.rampAt;
  out.glow = 1 - smoothstep((t - SHOW.rampAt) / (SHOW.end - SHOW.rampAt));
  out.wave = smoothstep((t - SHOW.floorAt) / SHOW.floorFor);
  const s = (t - SHOW.scanAt) / SHOW.scanFor;
  out.scan = Math.min(Math.max(s, 0), 1);
  out.scanGlow = smoothstep(s / 0.12) * (1 - smoothstep((s - 0.85) / 0.15));
  out.dust = smoothstep((t - SHOW.dustAt) / 1.0) * (1 - smoothstep((t - (SHOW.end - 1)) / 1.0));
  if (out.done) {
    out.glow = 0;
    out.scanGlow = 0;
    out.dust = 0;
  }
  return out;
}

/**
 * What may hold or cut a running show (owner, N11 2026-12-14): a hold (`showHold`: paused or tab
 * hidden) freezes time and silences new beats until play resumes; a cut (`showCut`) ends it and
 * lights the room at once, as if it had never been dark.
 */
export interface ShowWatch {
  /** The session is played (not the menu, not a load). */
  playing: boolean;
  /** The game is paused (Esc / pause menu): held where it is, not cut. */
  paused: boolean;
  /** The page is hidden (another tab, minimised): held where it is, not cut. */
  hidden: boolean;
  /** Another player of the LAN room stands in the shown room: it is theirs, lit. */
  peerInRoom: boolean;
  /** The room's switch is off now: the switch rules, not the show. */
  switchedOff: boolean;
  /** The door the show was opened through has shut… */
  doorShut: boolean;
  /** …which cuts it only with the player outside (walked in, the door shuts behind them). */
  playerInRoom: boolean;
  /** High with the room lights (quality.ts `lightShow`). */
  supported: boolean;
}

export const showCut = (w: ShowWatch): boolean =>
  !w.playing || w.peerInRoom || w.switchedOff || !w.supported || (w.doorShut && !w.playerInRoom);

/** Whether the show holds in place (time stopped, no sounds firing) until play resumes. */
export const showHold = (w: ShowWatch): boolean => w.paused || w.hidden;
