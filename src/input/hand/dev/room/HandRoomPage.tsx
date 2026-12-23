import { Camera, CameraOff, Check, Circle, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import * as THREE from 'three';
import { useT } from '@/app/i18n';
import { VIRTUAL_POINTERS } from '@/app/sim/virtualPointer';
import { useApplyTheme } from '@/app/theme/useApplyTheme';
import { useFrameLoop } from '@/ui/three/loop';
import { CameraPreview } from '../../CameraPreview';
import { handControl } from '../../handControl';
import { useHandStore } from '../../handStore';
import { createOneEuro } from '../../oneEuro';
import { createLab, GOALS, STEP, type Goal, type Lab, type RoomHand, THINGS } from './lab';
import { RoomScene } from './scene';
import { DEPTH_GAIN, distanceOf, jointsAround, rayAt } from './space';
import './room.css';

/** The mouse wheel moves what the mouse holds in depth (m per pixel). */
const WHEEL = 0.0004;
/** Physics steps made up for after a slow frame, at most. */
const MAX_STEPS = 5;
/** From this far closed on, the person means to take the thing (1: it is taken). */
const CLOSING = 0.5;
/** How near to the edge of the view (0..1) the hand is told to come back. */
const EDGE = 0.01;

interface Hand {
  inView: boolean;
  /** Where it points on the screen, 0..1 from the top-left corner. */
  u: number;
  v: number;
  room: RoomHand;
  /** When last seen, it might have been the other hand. */
  unsure: boolean;
  joints: THREE.Vector3[];
  closure: number;
  /** It was open since the last step. */
  opened: boolean;
  /** The camera's distance shakes more than its picture does. */
  distance: ReturnType<typeof createOneEuro>;
}

const makeHand = (): Hand => ({
  inView: false,
  u: 0,
  v: 0,
  room: { ray: new THREE.Ray(), depth: 0, grip: false },
  unsure: false,
  joints: Array.from({ length: 21 }, () => new THREE.Vector3()),
  closure: 0,
  opened: false,
  distance: createOneEuro({ minCutoff: 1.5, beta: 6 }),
});

type Hint = 'edge' | 'unsure' | 'free' | 'near' | 'closing' | 'empty' | 'taken' | 'holds';
type Counts = Lab['counts'];

/** What to tell the person about a hand, beside the hand. */
function hintOf({ u, v, unsure, closure }: Hand, state: ReturnType<Lab['view']>): Hint | null {
  if (!state) return null;
  if (state.state === 'holds') return 'holds';
  if (unsure) return 'unsure';
  if (Math.min(u, v, 1 - u, 1 - v) <= EDGE) return 'edge';
  return state.state === 'near' && closure >= CLOSING ? 'closing' : state.state;
}

/**
 * Dev server only (`?dev=room`): a lab bench like SimLab 3D's, to try hand control by camera on
 * things that fall, stack and roll. Nothing is recorded. The mouse is a hand too.
 */
export function HandRoomPage() {
  useApplyTheme();
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const lab = useRef<Lab | null>(null);
  const scene = useRef<RoomScene | null>(null);
  /** Time not yet stepped (s). */
  const left = useRef(0);
  const [[right, other, mouse]] = useState(() => [makeHand(), makeHand(), makeHand()] as const);
  const [ready, setReady] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [done, setDone] = useState<readonly Goal[]>([]);
  const [counts, setCounts] = useState<Counts>({ taken: 0, missed: 0, lost: 0 });
  const [hints, setHints] = useState<readonly { hint: Hint; shape: string }[]>([]);
  /** The hints' boxes, moved along with the hands without a render. */
  const chips = useRef<(HTMLParagraphElement | null)[]>([]);
  const [reading, setReading] = useState<{ rate: number; ms: number } | null>(null);
  const status = useHandStore((s) => s.status);
  const error = useHandStore((s) => s.error);
  const live = status === 'on';

  useEffect(() => {
    const el = host.current;
    let gone = false;
    createLab()
      .then((made) => {
        if (gone || !el) {
          made.dispose();
          return;
        }
        lab.current = made;
        scene.current = new RoomScene(el, THINGS, 3);
        setReady('ready');
      })
      .catch(() => {
        if (!gone) setReady('failed');
      });
    return () => {
      gone = true;
      handControl().stop();
      scene.current?.dispose();
      scene.current = null;
      lab.current?.dispose();
      lab.current = null;
    };
  }, []);

  useEffect(() => {
    const hands = [right, other] as const;
    let recent: { at: number; ms: number }[] = [];
    let shownAt = 0;
    const lose = (hand: Hand) => {
      hand.inView = false;
      hand.distance.reset();
    };
    const off = handControl().tap((frame) => {
      for (const i of [0, 1] as const) {
        const hand = hands[i];
        const pointer = VIRTUAL_POINTERS[i].getState();
        if (pointer.source !== 'hand') {
          lose(hand);
          continue;
        }
        hand.inView = true;
        hand.u = pointer.x;
        hand.v = pointer.y;
        hand.closure = pointer.closure ?? 0;
        hand.room.grip = pointer.pressed;
        hand.opened ||= !pointer.pressed;
        const seen = frame.tracked[i];
        hand.room.unsure = !seen?.sure;
        // Missed for a moment, it stays as it was, and takes nothing.
        if (!seen) continue;
        hand.unsure = !seen.sure;
        const d = distanceOf(seen.hand, frame.aspect);
        if (d !== null) {
          hand.room.depth = DEPTH_GAIN * hand.distance.filter(d, frame.sentAt / 1000);
        }
        jointsAround(seen.hand, hand.joints);
      }
      const now = performance.now();
      recent = [...recent, { at: now, ms: frame.latencyMs }].filter((r) => now - r.at <= 2000);
      const first = recent[0];
      if (now - shownAt < 500 || !first || first.at === now) return;
      shownAt = now;
      const ms = recent.map((r) => r.ms).sort((a, b) => a - b)[recent.length >> 1] ?? 0;
      setReading({ rate: ((recent.length - 1) * 1000) / (now - first.at), ms });
    });
    // A stopped camera sends no more frames: its hands must not stay in the room.
    const unsubscribe = useHandStore.subscribe((s) => {
      if (s.status === 'on') return;
      hands.forEach(lose);
      recent = [];
      setReading(null);
    });
    return () => {
      off();
      unsubscribe();
    };
  }, [right, other]);

  useFrameLoop(ready === 'ready', (dt) => {
    const bench = lab.current;
    const view = scene.current;
    if (!bench || !view) return;
    const hands = [right, other, mouse];
    // The mouse counts while its button is down, and until it has let go, also outside the view.
    // With the camera on, it counts only then.
    const mouseIn =
      mouse.room.grip ||
      !!bench.held(2) ||
      (mouse.inView && useHandStore.getState().status !== 'on');
    const inRoom = hands.map((h) => (h === mouse ? mouseIn : h.inView));
    for (const { inView, u, v, room } of hands) if (inView) rayAt(view.camera, u, v, room.ray);
    left.current = Math.min(left.current + dt, MAX_STEPS * STEP);
    for (; left.current >= STEP; left.current -= STEP) {
      // A hand that opened since the last step lets go, though it may have closed again.
      bench.step(
        hands.map((h, i) => (inRoom[i] ? (h.opened ? { ...h.room, grip: false } : h.room) : null)),
      );
      for (const h of hands) h.opened = false;
    }
    view.draw(
      bench,
      hands.map((h, i) => {
        const seen = inRoom[i] && bench.view(i);
        return seen ? { view: seen, joints: h.joints, closure: h.closure } : null;
      }),
      dt,
    );

    if (bench.done.size !== done.length) setDone([...bench.done]);
    const { taken, missed, lost } = bench.counts;
    if (taken !== counts.taken || missed !== counts.missed || lost !== counts.lost)
      setCounts({ taken, missed, lost });
    const next = [right, other].flatMap((hand, i) => {
      const seen = hand.inView ? bench.view(i) : undefined;
      const hint = hintOf(hand, seen);
      return hint ? [{ hint, shape: seen?.thing?.shape ?? 'cube', hand }] : [];
    });
    next.forEach(({ hand }, k) => {
      const chip = chips.current[k];
      const around = chip?.parentElement;
      if (!chip || !around) return;
      const w = around.clientWidth;
      const x = THREE.MathUtils.clamp(hand.u * w, chip.offsetWidth / 2, w - chip.offsetWidth / 2);
      chip.style.transform = `translateX(${x}px) translateX(-50%)`;
    });
    const same =
      next.length === hints.length &&
      next.every((n, k) => n.hint === hints[k]?.hint && n.shape === hints[k].shape);
    if (!same) setHints(next.map(({ hint, shape }) => ({ hint, shape })));
  });

  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    mouse.inView = true;
    mouse.u = THREE.MathUtils.clamp((e.clientX - box.left) / box.width, 0, 1);
    mouse.v = THREE.MathUtils.clamp((e.clientY - box.top) / box.height, 0, 1);
  };

  return (
    <main className="hand-room" data-testid="simlab-hand-room">
      <div className="hand-room__stage">
        <div
          ref={host}
          className="hand-room__view"
          role="img"
          aria-label={t('handRoom.view')}
          onPointerMove={follow}
          onPointerDown={(e) => {
            follow(e);
            e.currentTarget.setPointerCapture(e.pointerId);
            mouse.room.grip = true;
          }}
          onPointerUp={() => {
            mouse.room.grip = false;
          }}
          onPointerCancel={() => {
            mouse.room.grip = false;
          }}
          onPointerLeave={() => {
            mouse.inView = false;
          }}
          onWheel={(e) => {
            mouse.room.depth += e.deltaY * WHEEL;
          }}
        />
        {live &&
          hints.map(({ hint, shape }, k) => (
            <p
              key={k}
              ref={(el) => {
                chips.current[k] = el;
              }}
              className="hand-room__hint"
              data-hint={hint}
            >
              {t(`handRoom.hint.${hint}`, { thing: t(`handRoom.thing.${shape as 'cube'}`) })}
            </p>
          ))}
        {live && hints.length === 0 && (
          <p className="hand-room__hint hand-room__hint--still">{t('handRoom.hint.gone')}</p>
        )}
      </div>
      <aside className="hand-room__panel">
        <h1>{t('handRoom.title')}</h1>
        {ready === 'failed' && <p role="alert">{t('handRoom.failed')}</p>}
        {ready === 'loading' && <p role="status">{t('handRoom.loading')}</p>}
        {live && <CameraPreview className="hand-room__preview" reach />}
        {status === 'error' && <p role="alert">{t(`hand.error.${error ?? 'failed'}`)}</p>}
        {live || status === 'starting' ? (
          <>
            <p className="hand-panel__line" role="status">
              <span className="hand-panel__dot" data-live={live} aria-hidden="true" />
              {t(live ? 'hand.on' : 'hand.starting')}
            </p>
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                handControl().stop();
              }}
            >
              <CameraOff size={16} strokeWidth={1.75} aria-hidden="true" />
              {t('hand.stop')}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn btn--accent"
            onClick={() => {
              void handControl().start(2);
            }}
          >
            <Camera size={16} strokeWidth={1.75} aria-hidden="true" />
            {t('hand.start')}
          </button>
        )}
        {live && reading && (
          <p className="hand-room__reading">
            {t('handRoom.reading', { rate: Math.round(reading.rate), ms: Math.round(reading.ms) })}
          </p>
        )}
        {live && <p className="hand-room__reading">{t('handRoom.counts', { ...counts })}</p>}
        <ul className="hand-room__goals">
          {GOALS.map((goal) => {
            const ok = done.includes(goal);
            const Icon = ok ? Check : Circle;
            return (
              <li key={goal} data-ok={ok}>
                <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {t(`handRoom.goal.${goal}`)}
                  {ok && ` (${t('handRoom.done')})`}
                </span>
              </li>
            );
          })}
        </ul>
        <div className="hand-panel__actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              lab.current?.reset();
            }}
          >
            <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
            {t('handRoom.reset')}
          </button>
        </div>
        <p className="hand-panel__hint">{t(live ? 'handRoom.howHand' : 'handRoom.howMouse')}</p>
        <p className="hand-panel__hint">{t('handRoom.devOnly')}</p>
      </aside>
    </main>
  );
}
