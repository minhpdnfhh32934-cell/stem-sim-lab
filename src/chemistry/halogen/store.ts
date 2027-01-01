import { create } from 'zustand';
import { HALOGENS } from '../data/halogens';
import { checkedTemperature, sweepRange } from '../temperature';

/** Quantities the halogen trend chart can draw (F → I). */
export const HALOGEN_PROPERTIES = ['radius', 'en', 'ie', 'melting', 'boiling'] as const;
export type HalogenProperty = (typeof HALOGEN_PROPERTIES)[number];

/** Shared by "Nhóm halogen" and "Hydrogen halide · Muối halide": the halogen looked at. */
export interface HalogenState {
  z: number;
  property: HalogenProperty;
  /** t° (°C) of each lesson's run: X₂ melts and boils, HX boils. */
  temperatureC: number;
  hxTemperatureC: number;
}

/** The recorded temperatures on screen, °C (SGK Bảng 21.2, 22.2). */
export const X2_MARKS = HALOGENS.flatMap((h) => [h.melting_c, h.boiling_c]);
export const HX_MARKS = HALOGENS.map((h) => h.hx.boiling_c);

export const useHalogenStore = create<HalogenState>(() => ({
  z: 17,
  property: 'radius',
  temperatureC: sweepRange(X2_MARKS).rest,
  hxTemperatureC: sweepRange(HX_MARKS).rest,
}));

export function setHalogenTemperature(p: Partial<Record<keyof HalogenState, unknown>>): void {
  const s = useHalogenStore.getState();
  useHalogenStore.setState({
    temperatureC: checkedTemperature(X2_MARKS, p.temperatureC, s.temperatureC),
    hxTemperatureC: checkedTemperature(HX_MARKS, p.hxTemperatureC, s.hxTemperatureC),
  });
}

export function selectHalogen(z: unknown): void {
  if (typeof z === 'number' && HALOGENS.some((h) => h.z === z)) useHalogenStore.setState({ z });
}

export function selectHalogenProperty(p: unknown): void {
  if (HALOGEN_PROPERTIES.includes(p as HalogenProperty))
    useHalogenStore.setState({ property: p as HalogenProperty });
}
