// How a room's shell looks and how much light there is in it: the numbers of WorldRenderer.

import * as THREE from 'three';
import type { RoomDefinition } from '../../world/definitions';
import { zoneOf } from './zones';

/** The picture's exposure (tone mapping). */
export const EXPOSURE = 1.05;
/** The same once the eyes are used to a dark room (rooms.json `dark`): never above 1.55. */
export const DARK_EXPOSURE = 1.45;

/** The painted ceiling. */
export const CEILING = '#f7f8fa';
/** A darkened room's ceiling (rooms.json `dark`): matte black, as a darkroom's. */
export const DARK_CEILING = '#121519';
/** Enhanced rooms' skirting: one painted trim, lighter than its floor's shadow. */
export const SKIRTING = '#8C98A4';
export const DARK_SKIRTING = '#3d434a';
/**
 * The dark one stays in a darkened room (the light one ran round its walls as a bright band) and in
 * the Chemistry and Biology rooms, closed for now: their look is not touched.
 */
export const skirtingOf = ({ dark, style }: Pick<RoomDefinition, 'dark' | 'style'>): string =>
  dark || style === 'orbital-module' || style === 'greenhouse' ? DARK_SKIRTING : SKIRTING;
export const SKIRTING_ROUGHNESS = 0.55;
/** Enhanced: matte paint on the walls, a sealed floor with a little sheen under the sun. */
export const WALL_ROUGHNESS = 0.92;
export const FLOOR_ROUGHNESS = 0.62;
/** How much of its zone's pale tone a lit topic room's floor takes: the labs shared one grey. */
const FLOOR_TINT = 0.3;
export function floorColorOf(
  room: Pick<RoomDefinition, 'floorColor' | 'dark' | 'zone'>,
): THREE.Color {
  const color = new THREE.Color(room.floorColor);
  const zone = room.dark ? null : zoneOf(room);
  return zone ? color.lerp(new THREE.Color(zone.pale), FLOOR_TINT) : color;
}
/**
 * Enhanced scenes: the ceiling's own soft glow (emissive, its colour × this). No light here reaches
 * a downward face but the hemisphere's ground, so the whitest paint rendered darker than the walls
 * (113 against 167–179 of 255); 0.2 brings it level with them and below the lamps at every graphics
 * quality (measured, P3.11), standing in for the lamps' light and the bounce off the walls.
 */
export const CEILING_GLOW = 0.2;
/**
 * The hemisphere light dims by this much per unit of room light, so the room is not lit twice:
 * High keeps Medium's brightness. Measured: the factor that brings matte walls to Medium's
 * brightness (median of 10 wall patches in four views, 3.8–5.1; ceilings need less, floors more).
 * 3, set by eye (P3.5), left every surface brighter.
 */
export const HEMISPHERE_GIVES_WAY = 4.9;
/**
 * Enhanced scenes: the hemisphere's share, the soft light the rooms' own lights bounce about; the
 * room lights (world/lighting.ts) are the key. Below it shadowed sides went black. 0.55 in phase
 * UX2 (set on the RTX 5070 Laptop stills); 0.8 since Phase T-1a (Phú, 2026-11-05: every lab
 * clearly lit, no dim corners): walls far from a key — the 18 m Physics Lab's west end, its
 * whiteboard — were dark grey. Flatter shading, traded for seeing everything.
 */
export const INDOOR_AMBIENT = 0.8;
/**
 * The hemisphere's share while the player stands in a dark room (rooms.json `dark`: the optics
 * darkroom), whatever the preset's room light. Its walls are navy and charcoal, its ceiling black,
 * and its one fill keeps inside them; under High its own captured light (the reflections)
 * is near black too, so the 0.41 left after giving way to it lit almost nothing (2026-12-12: the
 * booth read as black walls at High). Its glow (spectrum, laser, signs) is emissive and still
 * stands out. A look value, set on the RTX 5070 Laptop stills.
 */
export const DARK_ROOM_AMBIENT = 1.6;
/**
 * The share of the indirect light (ambient, environment, reflections) a room keeps with its lights
 * switched off, and of Low's sun and fill where the player stands in one: daylight through the door
 * and the corridor. A look value.
 */
export const SWITCHED_OFF_AMBIENT = 0.12;
/** The hemisphere's share in a scene without room lights: enhanced, and basic. */
export const UNLIT_AMBIENT = { enhanced: 1.25, basic: 1.6 } as const;
