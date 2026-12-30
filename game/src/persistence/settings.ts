import { FIRST_VISIT_LANGUAGE, LANGUAGES, type Language } from '../core/i18n';
import type { Logger } from '../core/Logger';
import { describeError } from '../core/SystemRunner';
import { RUN_MODES, type RunMode, VIEW_BOB_LEVELS, type ViewBobLevel } from '../core/config';
import type { SaveStorage } from './SaveSystem';

/**
 * A preference of the browser, not of a playthrough: each under its own key, outside every save.
 * `name` and `fallback` only word the warnings ("the language", "Vietnamese").
 */
interface Setting<T> {
  key: string;
  options: readonly T[];
  fallback: T;
  name: string;
  fallbackName: string;
}

/** The value picked on an earlier visit; the fallback if none was or the stored text is not one. */
function load<T>(storage: SaveStorage, log: Logger, s: Setting<T>): T {
  let stored: string | null;
  try {
    stored = storage.read(s.key);
  } catch (error) {
    log.warn(`Could not read ${s.name}: ${describeError(error)}; using ${s.fallbackName}`);
    return s.fallback;
  }
  const value = s.options.find((o) => String(o) === stored);
  if (stored !== null && value === undefined) {
    log.warn(
      `Stored ${s.name.replace(/^the /, '')} "${stored}" is not one of ${s.options.join(', ')}; using ${s.fallbackName}`,
    );
  }
  return value ?? s.fallback;
}

/** Remembers a value for the next visit; if the browser refuses, it lasts until the tab closes. */
function save<T>(storage: SaveStorage, log: Logger, s: Setting<T>, value: T): void {
  try {
    storage.write(s.key, String(value));
  } catch (error) {
    log.warn(`Could not remember ${s.name}: ${describeError(error)}`);
  }
}

const LANGUAGE: Setting<Language> = {
  key: 'simlab.settings.language',
  options: LANGUAGES,
  fallback: FIRST_VISIT_LANGUAGE,
  name: 'the language',
  fallbackName: 'Vietnamese',
};

/** The language picked on an earlier visit; Vietnamese if none was or the stored value is not one. */
export const loadLanguage = (storage: SaveStorage, log: Logger): Language =>
  load(storage, log, LANGUAGE);
export const saveLanguage = (storage: SaveStorage, language: Language, log: Logger): void =>
  save(storage, log, LANGUAGE, language);

/** Frame-rate caps the settings offer (frames per second); 0 is no cap of the game's own. */
export const FRAME_CAPS = [30, 60, 90, 120, 0] as const;
export type FrameCap = (typeof FRAME_CAPS)[number];
/**
 * 60 FPS (user decision 08/12/2026: phones ran hot at the display's own 90-120 Hz): an even pace on
 * most displays, locked to their vsync (FrameClock). 0 (no cap) stays an option.
 */
export const DEFAULT_FRAME_CAP: FrameCap = 60;
const FRAME_CAP: Setting<FrameCap> = {
  key: 'simlab.settings.frameCap',
  options: FRAME_CAPS,
  fallback: DEFAULT_FRAME_CAP,
  name: 'the frame-rate cap',
  fallbackName: '60 FPS',
};

export const loadFrameCap = (storage: SaveStorage, log: Logger): FrameCap =>
  load(storage, log, FRAME_CAP);
export const saveFrameCap = (storage: SaveStorage, cap: FrameCap, log: Logger): void =>
  save(storage, log, FRAME_CAP, cap);

/**
 * Graphics quality presets (what each turns on: platform/render/quality.ts). Medium by default: a
 * simulator meets every kind of machine. Three since 2026-12-14 (owner): Ultra was removed and High
 * is the top; a stored 'ultra' loads as 'high' (loadGraphicsQuality).
 */
export const GRAPHICS_QUALITIES = ['low', 'medium', 'high'] as const;
export type GraphicsQuality = (typeof GRAPHICS_QUALITIES)[number];
export const DEFAULT_GRAPHICS_QUALITY: GraphicsQuality = 'medium';
const GRAPHICS_QUALITY: Setting<GraphicsQuality> = {
  key: 'simlab.settings.graphics',
  options: GRAPHICS_QUALITIES,
  fallback: DEFAULT_GRAPHICS_QUALITY,
  name: 'the graphics quality',
  fallbackName: 'medium',
};
/**
 * Where the five levels before 2026-11-18 were kept, and what each is now: the same look under
 * its new name (the former Medium, gone, to the nearest: Medium).
 */
const OLD_GRAPHICS_KEY = 'simlab.settings.graphicsQuality';
const RENAMED: Readonly<Record<string, GraphicsQuality>> = {
  low: 'low',
  medium: 'medium',
  high: 'medium',
  ultra: 'high',
  max: 'high', // Ultra at the time; removed 2026-12-14
};

/**
 * A level kept under the old key (before 2026-11-18) moved to the new key, renamed, once: the new
 * key wins when both are there. Unreadable storage leaves it (reading the level says so).
 */
function moveOldGraphics(storage: SaveStorage): void {
  try {
    const current = storage.read(GRAPHICS_QUALITY.key);
    if (current === 'ultra') storage.write(GRAPHICS_QUALITY.key, 'high'); // removed 2026-12-14
    if (current !== null) return;
    const old = storage.read(OLD_GRAPHICS_KEY);
    const renamed = old === null ? undefined : RENAMED[old];
    if (renamed) storage.write(GRAPHICS_QUALITY.key, renamed);
  } catch {
    // Unreadable storage: reading the level fails next and says so (load).
  }
}

export function loadGraphicsQuality(storage: SaveStorage, log: Logger): GraphicsQuality {
  moveOldGraphics(storage);
  return load(storage, log, GRAPHICS_QUALITY);
}
/** Whether a valid preset was picked on an earlier visit (else the game may suggest one). */
export function graphicsQualityChosen(storage: SaveStorage): boolean {
  try {
    const old = storage.read(OLD_GRAPHICS_KEY);
    return (
      GRAPHICS_QUALITIES.some((q) => q === storage.read(GRAPHICS_QUALITY.key)) ||
      (old !== null && RENAMED[old] !== undefined)
    );
  } catch {
    return false;
  }
}

export const saveGraphicsQuality = (
  storage: SaveStorage,
  quality: GraphicsQuality,
  log: Logger,
): void => save(storage, log, GRAPHICS_QUALITY, quality);

/** The sound's mixer (Phase S): the overall volume and one for each kind of sound. */
export const AUDIO_BUSES = ['master', 'music', 'effects', 'room', 'interface', 'voice'] as const;
export type AudioBus = (typeof AUDIO_BUSES)[number];
/** Volume steps the settings offer (%). */
export const VOLUMES: readonly number[] = Array.from({ length: 21 }, (_, i) => i * 5);
export const DEFAULT_VOLUMES: Readonly<Record<AudioBus, number>> = {
  master: 80,
  // Phú (2026-11-05): chill and subtle, yet easy to hear (50 % was too quiet).
  music: 70,
  effects: 100,
  room: 70,
  interface: 70,
  // Phase Y: the teacher's spoken lines (the browser's speech), under the overall volume.
  voice: 100,
};
const volume = (bus: AudioBus): Setting<number> => ({
  key: `simlab.settings.volume.${bus}`,
  options: VOLUMES,
  fallback: DEFAULT_VOLUMES[bus],
  name: `the ${bus} volume`,
  fallbackName: `${DEFAULT_VOLUMES[bus]} %`,
});
const MUTED: Setting<boolean> = {
  key: 'simlab.settings.muted',
  options: [false, true],
  fallback: false,
  name: 'the mute',
  fallbackName: 'sound on',
};

export function loadVolumes(storage: SaveStorage, log: Logger): Record<AudioBus, number> {
  const out = { ...DEFAULT_VOLUMES };
  for (const bus of AUDIO_BUSES) out[bus] = load(storage, log, volume(bus));
  return out;
}
export const saveVolume = (storage: SaveStorage, bus: AudioBus, value: number, log: Logger): void =>
  save(storage, log, volume(bus), value);
export const loadMuted = (storage: SaveStorage, log: Logger): boolean => load(storage, log, MUTED);
export const saveMuted = (storage: SaveStorage, muted: boolean, log: Logger): void =>
  save(storage, log, MUTED, muted);

/**
 * Rooms out of sight are not drawn (world/dormancy.ts): on unless the player turns it off, e.g. to
 * compare the frame rate.
 */
const ROOM_SLEEP: Setting<boolean> = {
  key: 'simlab.settings.roomSleep',
  options: [false, true],
  fallback: true,
  name: 'the setting for rooms out of sight',
  fallbackName: 'rooms out of sight not drawn',
};
export const loadRoomSleep = (storage: SaveStorage, log: Logger): boolean =>
  load(storage, log, ROOM_SLEEP);
export const saveRoomSleep = (storage: SaveStorage, on: boolean, log: Logger): void =>
  save(storage, log, ROOM_SLEEP, on);

/**
 * The lights-on show as a lab's door opens (owner, 2026-12-10: render/lightShow.ts), at High and
 * Ultra since 2026-12-13 (owner; quality.ts `lightShow`): on unless the player turns it off;
 * nothing at the other presets.
 */
const LIGHT_SHOW: Setting<boolean> = {
  key: 'simlab.settings.lightShow',
  options: [false, true],
  fallback: true,
  name: 'the lights-on show',
  fallbackName: 'on',
};
export const loadLightShow = (storage: SaveStorage, log: Logger): boolean =>
  load(storage, log, LIGHT_SHOW);
export const saveLightShow = (storage: SaveStorage, on: boolean, log: Logger): void =>
  save(storage, log, LIGHT_SHOW, on);

/**
 * The main menu's background (Phú 2026-11-18): the game's own (its stars), or the live wallpaper
 * (Minh and Khoa on the roof, platform/wallpaper) laid out round. The live one unless the game's
 * own is chosen (Phú, later that day); at Low the menu shows the game's own whatever is chosen.
 */
export const MENU_BACKGROUNDS = ['default', 'live'] as const;
export type MenuBackground = (typeof MENU_BACKGROUNDS)[number];
const MENU_BACKGROUND: Setting<MenuBackground> = {
  key: 'simlab.settings.menuBackground',
  options: MENU_BACKGROUNDS,
  fallback: 'live',
  name: 'the menu background',
  fallbackName: 'the live one',
};
export const loadMenuBackground = (storage: SaveStorage, log: Logger): MenuBackground =>
  load(storage, log, MENU_BACKGROUND);
export const saveMenuBackground = (
  storage: SaveStorage,
  background: MenuBackground,
  log: Logger,
): void => save(storage, log, MENU_BACKGROUND, background);

/** Who a new game is played as (one of `ids`): the one chosen last, the first until one is. */
const character = (ids: readonly string[]): Setting<string> => ({
  key: 'simlab.settings.character',
  options: ids,
  fallback: ids[0] ?? '',
  name: 'the character',
  fallbackName: 'the first one',
});
export const loadCharacter = (storage: SaveStorage, ids: readonly string[], log: Logger): string =>
  load(storage, log, character(ids));
export const saveCharacter = (storage: SaveStorage, id: string, log: Logger): void =>
  save(storage, log, character([]), id);

/**
 * How this browser plays (Phú 2026-11-30, Settings › Controls): as the device is found ('auto'),
 * as a computer (keyboard and mouse) or as a phone or tablet (touch buttons). Read once at start:
 * the controls are built for it, so a change applies when the game starts again.
 */
export const DEVICE_MODES = ['auto', 'computer', 'mobile'] as const;
export type DeviceMode = (typeof DEVICE_MODES)[number];
const DEVICE_MODE: Setting<DeviceMode> = {
  key: 'simlab.settings.device',
  options: DEVICE_MODES,
  fallback: 'auto',
  name: 'the device mode',
  fallbackName: 'the device found',
};
export const loadDeviceMode = (storage: SaveStorage, log: Logger): DeviceMode =>
  load(storage, log, DEVICE_MODE);
export const saveDeviceMode = (storage: SaveStorage, mode: DeviceMode, log: Logger): void =>
  save(storage, log, DEVICE_MODE, mode);

/**
 * Whether the player has been shown the way to the live menu background (Phú 2026-11-18: on a
 * first start, red dots on Settings, then on Graphics, then on Menu background).
 */
const LIVE_HINT_SEEN: Setting<boolean> = {
  key: 'simlab.settings.liveHintSeen',
  options: [false, true],
  fallback: false,
  name: 'the live background hint',
  fallbackName: 'not seen',
};
export const loadLiveHintSeen = (storage: SaveStorage, log: Logger): boolean =>
  load(storage, log, LIVE_HINT_SEEN);
export const saveLiveHintSeen = (storage: SaveStorage, log: Logger): void =>
  save(storage, log, LIVE_HINT_SEEN, true);

/** Look sensitivity steps (× the configured mouse sensitivity): the mouse, a finger's drag, a pad. */
export const LOOK_SENSITIVITIES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3] as const;
export type LookSensitivity = (typeof LOOK_SENSITIVITIES)[number];
const LOOK_SENSITIVITY: Setting<LookSensitivity> = {
  key: 'simlab.settings.lookSensitivity',
  options: LOOK_SENSITIVITIES,
  fallback: 1,
  name: 'the look sensitivity',
  fallbackName: '1×',
};
export const loadLookSensitivity = (storage: SaveStorage, log: Logger): LookSensitivity =>
  load(storage, log, LOOK_SENSITIVITY);
export const saveLookSensitivity = (
  storage: SaveStorage,
  value: LookSensitivity,
  log: Logger,
): void => save(storage, log, LOOK_SENSITIVITY, value);

/** Looking by tilting a phone or tablet (its gyroscope): off until the player turns it on. */
const TILT_LOOK: Setting<boolean> = {
  key: 'simlab.settings.tiltLook',
  options: [false, true],
  fallback: false,
  name: 'the tilt-to-look setting',
  fallbackName: 'off',
};
export const loadTiltLook = (storage: SaveStorage, log: Logger): boolean =>
  load(storage, log, TILT_LOOK);
export const saveTiltLook = (storage: SaveStorage, on: boolean, log: Logger): void =>
  save(storage, log, TILT_LOOK, on);

/** How far the view turns for the device's turn (×; 1: as far as the device turned). */
const TILT_SENSITIVITY: Setting<LookSensitivity> = {
  key: 'simlab.settings.tiltSensitivity',
  options: LOOK_SENSITIVITIES,
  fallback: 1,
  name: 'the tilt sensitivity',
  fallbackName: '1×',
};
export const loadTiltSensitivity = (storage: SaveStorage, log: Logger): LookSensitivity =>
  load(storage, log, TILT_SENSITIVITY);
export const saveTiltSensitivity = (
  storage: SaveStorage,
  value: LookSensitivity,
  log: Logger,
): void => save(storage, log, TILT_SENSITIVITY, value);

/** The tilt's directions reversed (both: a device whose sensors are mounted the other way). */
const TILT_INVERT: Setting<boolean> = {
  key: 'simlab.settings.tiltInvert',
  options: [false, true],
  fallback: false,
  name: 'the tilt inversion',
  fallbackName: 'not inverted',
};
export const loadTiltInvert = (storage: SaveStorage, log: Logger): boolean =>
  load(storage, log, TILT_INVERT);
export const saveTiltInvert = (storage: SaveStorage, on: boolean, log: Logger): void =>
  save(storage, log, TILT_INVERT, on);

/**
 * How much the view bobs and sways with the steps (owner, 2026-12-08: Settings › Controls):
 * reduced unless the player picks full or turns it off (owner, 2026-12-18: the default eases the
 * screen's shake; drawing only: aim and rays never move with it). A stored choice is kept.
 */
const VIEW_BOB: Setting<ViewBobLevel> = {
  key: 'simlab.settings.viewBob',
  options: VIEW_BOB_LEVELS,
  fallback: 'reduced',
  name: 'the view bob',
  fallbackName: 'reduced',
};

/**
 * How the player runs (owner, 2026-12-18: Settings › Controls): 'auto' runs whenever moving and
 * the run key (Shift) walks; 'hold' walks and the run key runs. Auto unless the player picks hold.
 */
const RUN_MODE: Setting<RunMode> = {
  key: 'simlab.settings.runMode',
  options: RUN_MODES,
  fallback: 'auto',
  name: 'the run mode',
  fallbackName: 'auto',
};
export const loadRunMode = (storage: SaveStorage, log: Logger): RunMode =>
  load(storage, log, RUN_MODE);
export const saveRunMode = (storage: SaveStorage, mode: RunMode, log: Logger): void =>
  save(storage, log, RUN_MODE, mode);
export const loadViewBob = (storage: SaveStorage, log: Logger): ViewBobLevel =>
  load(storage, log, VIEW_BOB);
export const saveViewBob = (storage: SaveStorage, level: ViewBobLevel, log: Logger): void =>
  save(storage, log, VIEW_BOB, level);

/**
 * The effect of taking damage from a fall (owner, 2026-12-10: Settings › Controls, beside the view
 * bob): red edges, a jolt, a blur, a sway getting up. On unless the player turns it off.
 */
const HURT_EFFECT: Setting<boolean> = {
  key: 'simlab.settings.hurtEffect',
  options: [true, false],
  fallback: true,
  name: 'the hurt effect',
  fallbackName: 'on',
};
export const loadHurtEffect = (storage: SaveStorage, log: Logger): boolean =>
  load(storage, log, HURT_EFFECT);
export const saveHurtEffect = (storage: SaveStorage, on: boolean, log: Logger): void =>
  save(storage, log, HURT_EFFECT, on);
