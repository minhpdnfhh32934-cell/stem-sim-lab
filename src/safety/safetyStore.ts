import { create } from 'zustand';
import { isAndroid, useIsAndroid } from '@/app/android/platform';
import { getSafety, type IncidentKind, type SafetyStatus } from './safety';

export interface SafetyUiState {
  /** Null until the first `loadSafety()` answers. */
  status: SafetyStatus | null;
  /** The gate was opened from Settings (to answer again). */
  gateRequested: boolean;
  privacyOpen: boolean;
}

export const useSafetyStore = create<SafetyUiState>()(() => ({
  status: null,
  gateRequested: false,
  privacyOpen: false,
}));

export async function loadSafety(): Promise<SafetyStatus> {
  const status = await getSafety().status();
  useSafetyStore.setState({ status });
  return status;
}

/** The current status (loads it once if needed). */
export async function currentSafety(): Promise<SafetyStatus> {
  return useSafetyStore.getState().status ?? loadSafety();
}

export function setSafetyStatus(status: SafetyStatus): void {
  useSafetyStore.setState({ status });
}

/**
 * The learner answered "under 18": the AI stays off (the gate in Rust refuses every AI call).
 * Ways into AI Teacher read `teacherBlock`, which adds the phone reason.
 */
export function teacherLocked(s: SafetyUiState): boolean {
  return s.status?.minor === true;
}

/** Why AI Teacher's door is locked, or null while it is open. */
export type TeacherBlock = 'phone' | 'age' | null;

/**
 * The one rule every way into AI Teacher follows (#246; the phone reason since plan #402): the
 * launch card, the home card, the chat bubble, Ctrl+K, "Hỏi thầy" in the 3D lessons and
 * `openTeacher` itself. The Android copy has no AI yet (said first: turning 18 would not open it
 * there); otherwise the learner answered "under 18". Both stay visible and say why.
 */
export function teacherBlock(s: SafetyUiState, android = isAndroid()): TeacherBlock {
  if (android) return 'phone';
  return teacherLocked(s) ? 'age' : null;
}

/** `teacherBlock` for components: follows the safety store and the platform. */
export function useTeacherBlock(): TeacherBlock {
  const android = useIsAndroid();
  return useSafetyStore((s) => teacherBlock(s, android));
}

/** The sentence that says why AI Teacher is locked. */
export const TEACHER_BLOCK_TEXT = {
  phone: 'teacher.phoneLocked',
  age: 'teacher.ageLocked',
} as const;

/** Should the first-run gate be on screen? */
export function gateVisible(s: SafetyUiState): boolean {
  const st = s.status;
  if (!st) return false;
  return s.gateRequested || !st.answered;
}

export function useGateVisible(): boolean {
  return useSafetyStore(gateVisible);
}

export function openGate(): void {
  useSafetyStore.setState({ gateRequested: true });
}

export function closeGate(): void {
  useSafetyStore.setState({ gateRequested: false });
}

/** Records an incident (kind and time only). Never fails the caller. */
export function logIncident(kind: IncidentKind): void {
  void getSafety()
    .logIncident(kind)
    .catch(() => undefined);
}

export function openPrivacy(): void {
  useSafetyStore.setState({ privacyOpen: true });
}

export function closePrivacy(): void {
  useSafetyStore.setState({ privacyOpen: false });
}
