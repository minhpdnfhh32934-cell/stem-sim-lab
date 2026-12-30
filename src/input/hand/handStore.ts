import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { keptIfRoom } from '@/app/storage';
import type { HandPose } from './types';

export type HandStatus = 'off' | 'starting' | 'on' | 'error';
/** Why the camera did not start (shown in words, never as a code). */
export type HandError = 'denied' | 'noCamera' | 'unsupported' | 'lost' | 'failed';

export const SENSITIVITY = { min: 0.5, max: 2, step: 0.1, initial: 1 } as const;

interface HandSettings {
  /** The chosen camera's deviceId (an external camera later); null = the system default. */
  deviceId: string | null;
  /** The small mirrored picture of the camera beside the stage. */
  preview: boolean;
  /** Higher = a smaller hand movement crosses the whole stage. */
  sensitivity: number;
}

interface HandRuntime {
  status: HandStatus;
  error: HandError | null;
  /** The live camera stream while on, for the preview only. Never stored. */
  stream: MediaStream | null;
  /** What each hand in view shows right now; empty with no hand. */
  poses: HandPose[];
  /** The tracker reads the hand less often than the tier asks (StatusBar notice). */
  slowed: boolean;
}

export type HandState = HandSettings &
  HandRuntime & {
    setDeviceId: (id: string | null) => void;
    setPreview: (on: boolean) => void;
    setSensitivity: (v: number) => void;
  };

const RUNTIME: HandRuntime = {
  status: 'off',
  error: null,
  stream: null,
  poses: [],
  slowed: false,
};

const clampSensitivity = (v: number): number =>
  Number.isFinite(v)
    ? Math.min(SENSITIVITY.max, Math.max(SENSITIVITY.min, v))
    : SENSITIVITY.initial;

/** Hand control by camera: settings kept in `stemsim.hand`, everything else in memory only. */
export const useHandStore = create<HandState>()(
  persist(
    (set) => ({
      deviceId: null,
      preview: true,
      sensitivity: SENSITIVITY.initial,
      ...RUNTIME,
      setDeviceId: (deviceId) => {
        set({ deviceId });
      },
      setPreview: (preview) => {
        set({ preview });
      },
      setSensitivity: (v) => {
        set({ sensitivity: clampSensitivity(v) });
      },
    }),
    {
      name: 'stemsim.hand',
      version: 1,
      storage: keptIfRoom(),
      partialize: (s): HandSettings => ({
        deviceId: s.deviceId,
        preview: s.preview,
        sensitivity: s.sensitivity,
      }),
      merge: (saved, current) => {
        const s = (saved ?? {}) as Partial<HandSettings>;
        return {
          ...current,
          deviceId: typeof s.deviceId === 'string' ? s.deviceId : null,
          preview: typeof s.preview === 'boolean' ? s.preview : true,
          sensitivity: clampSensitivity(
            typeof s.sensitivity === 'number' ? s.sensitivity : SENSITIVITY.initial,
          ),
        };
      },
    },
  ),
);

/** The runtime part back to "off" (settings kept). */
export function resetHandRuntime(): void {
  useHandStore.setState(RUNTIME);
}
