import type { Zone } from '../../world/definitions';

export type { Zone };

/**
 * A topic zone's colours, the one source for the dressing: `line` (signs, floor line, door
 * outline), `field` (the painted wall facing the door), `pale` (drawn lines on the field, and a tint
 * of the floor).
 */
export interface ZoneColors {
  readonly line: string;
  readonly field: string;
  readonly pale: string;
}

export const ZONE_COLORS: Readonly<Record<Zone, ZoneColors>> = {
  kinematics: { line: '#F2A33A', field: '#8C754B', pale: '#DAD7CE' },
  electricity: { line: '#34C6F4', field: '#366879', pale: '#AFD9E8' },
  dynamics: { line: '#3FBF7F', field: '#496C5A', pale: '#BBDAC9' },
  energy: { line: '#E8892B', field: '#6F584D', pale: '#E2CCC2' },
  // The darkroom stays near black: its only colour is the violet line.
  optics: { line: '#8A5CF0', field: '#15161D', pale: '#8A5CF0' },
  matter: { line: '#3B82F6', field: '#3E5E8D', pale: '#B6D3FE' },
  waves: { line: '#2BB5A8', field: '#3B6D6B', pale: '#B1DBD8' },
  // Its floor stays grey (`pale` tints a room's floor): red there would mark a danger.
  magnetism: { line: '#D94848', field: '#7B4B51', pale: '#D8DBE1' },
};

/** The colours of a room's zone, or null: a room of no zone. */
export function zoneOf(room: { readonly zone?: Zone | undefined }): ZoneColors | null {
  return room.zone ? ZONE_COLORS[room.zone] : null;
}
