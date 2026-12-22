import { useEffect, useRef } from 'react';
import { useT } from '@/app/i18n';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { toast } from '@/ui/toast';
import { BreakTimer } from './breakReminder';

const CHECK_MS = 30_000;
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const;

/** Input inside a frame of the same origin (SimLab 3D, GameDialog), passed on to this window. */
export const FRAME_ACTIVITY = 'simlab:activity';

/**
 * A frame's input never reaches this window, so without this the reminder takes a learner playing
 * SimLab 3D for idle. Listens in the capture phase (a game that stops an event still counts it);
 * no undo: the listeners go with the frame's document.
 */
export function forwardFrameActivity(frame: Window): void {
  const pass = () => window.dispatchEvent(new Event(FRAME_ACTIVITY));
  try {
    for (const e of EVENTS) frame.addEventListener(e, pass, { capture: true, passive: true });
  } catch {
    // A frame that left for another origin cannot be read: its input is not counted.
  }
}

/** Shows "Bạn đã học khoảng 45 phút liên tục…" once per 45 minutes of continuous use. */
export function useBreakReminder(): void {
  const t = useT();
  // The timer must survive re-renders (and language changes): keep `t` in a ref.
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);
  useEffect(() => {
    const timer = new BreakTimer();
    const remind = () => {
      toast(tRef.current('learn.breakReminder'), 'info', 20_000);
    };
    let lastSeen = 0;
    const onActivity = () => {
      const now = Date.now();
      // Pointer moves fire often: one activity per second is enough.
      if (now - lastSeen < 1000) return;
      lastSeen = now;
      if (timer.activity(now)) remind();
    };
    const tick = () => {
      const now = Date.now();
      const watching =
        document.visibilityState === 'visible' && useWorkspaceStore.getState().playing;
      if (watching ? timer.activity(now) : timer.check(now)) remind();
    };
    const events = [...EVENTS, FRAME_ACTIVITY];
    for (const e of events) window.addEventListener(e, onActivity, { passive: true });
    const id = window.setInterval(tick, CHECK_MS);
    return () => {
      for (const e of events) window.removeEventListener(e, onActivity);
      window.clearInterval(id);
    };
  }, []);
}
