import { Camera, CameraOff, Check, Circle, Move3d, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import * as THREE from 'three';
import { useT } from '@/app/i18n';
import { VIRTUAL_POINTERS } from '@/app/sim/virtualPointer';
import { useApplyTheme } from '@/app/theme/useApplyTheme';
import { useFrameLoop } from '@/ui/three/loop';
import { CameraPreview } from '../../CameraPreview';
import { classifyHand } from '../../gestures';
import { handControl } from '../../handControl';
import { useHandStore } from '../../handStore';
import { createLab, GOALS, STEP, type Goal, type Lab, type RoomHand, THINGS } from './lab';
import { RoomScene, type DrawnHand } from './scene';
import { createDepth, createGrip, distanceOf, jointsAround, pointAt, REACH } from './space';
import './room.css';

/** The mouse starts over the things in front; its wheel moves it in depth (m per pixel). */
const MOUSE_Z = 0.02;
const WHEEL = 0.0004;
/** Physics steps made up for after a slow frame, at most. */
const MAX_STEPS = 5;

interface HandState {
  inView: boolean;
  /** Where it points on the screen, 0..1 from the top-left corner. */
  u: number;
  v: number;
  room: RoomHand;
  drawn: DrawnHand;
}

const makeHand = (): HandState => ({
  inView: false,
  u: 0,
  v: 0,
  room: { x: 0, y: 0, z: MOUSE_Z, grip: false },
  drawn: {
    grip: new THREE.Vector3(),
    joints: Array.from({ length: 21 }, () => new THREE.Vector3()),
    closed: false,
    target: null,
  },
});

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
  const [depth] = useState(createDepth);
  const [ready, setReady] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [done, setDone] = useState<readonly Goal[]>([]);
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
    const grips = [createGrip(), createGrip()] as const;
    let recent: { at: number; ms: number }[] = [];
    let shownAt = 0;
    const lose = (i: 0 | 1) => {
      hands[i].inView = false;
      depth.lost(i);
      grips[i].reset();
    };
    const off = handControl().tap((frame) => {
      for (const i of [0, 1] as const) {
        const { hand, sure } = frame.tracked[i] ?? {};
        const pointer = VIRTUAL_POINTERS[i].getState();
        if (!hand || pointer.source !== 'hand') {
          lose(i);
          continue;
        }
        const state = hands[i];
        state.inView = true;
        const pose = classifyHand(hand.world, pointer.pressed);
        const grip = grips[i].update(pointer.pressed, pose, !!sure);
        const z = depth.z(i, distanceOf(hand, frame.aspect), frame.sentAt / 1000);
        state.room.grip = grip !== 'open';
        state.room.unsure = !sure;
        if (grip !== 'opening') {
          state.u = pointer.x;
          state.v = pointer.y;
          state.room.z = z;
        }
        jointsAround(hand, state.drawn.joints);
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
      lose(0);
      lose(1);
      depth.recentre();
      recent = [];
      setReading(null);
    });
    return () => {
      off();
      unsubscribe();
    };
  }, [right, other, depth]);

  useFrameLoop(ready === 'ready', (dt) => {
    const bench = lab.current;
    const view = scene.current;
    if (!bench || !view) return;
    const hands = [right, other, mouse];
    for (const { inView, u, v, room, drawn } of hands) {
      if (!inView) continue;
      pointAt(view.camera, u, v, room.z, drawn.grip);
      room.x = drawn.grip.x;
      room.y = drawn.grip.y;
      drawn.closed = room.grip;
    }
    left.current = Math.min(left.current + dt, MAX_STEPS * STEP);
    for (; left.current >= STEP; left.current -= STEP) {
      bench.step(hands.map((h) => (h.inView ? h.room : null)));
    }
    hands.forEach(({ room, drawn }, i) => {
      drawn.target = bench.held(i) ?? (room.grip ? null : bench.inReach(room));
    });
    view.draw(
      bench,
      hands.map((h) => (h.inView ? h.drawn : null)),
      dt,
    );
    if (bench.done.size !== done.length) setDone([...bench.done]);
  });

  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    mouse.inView = true;
    mouse.u = (e.clientX - box.left) / box.width;
    mouse.v = (e.clientY - box.top) / box.height;
  };

  return (
    <main className="hand-room" data-testid="simlab-hand-room">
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
          const z = mouse.room.z + e.deltaY * WHEEL;
          mouse.room.z = Math.min(REACH.near, Math.max(REACH.far, z));
        }}
      />
      <aside className="hand-room__panel">
        <h1>{t('handRoom.title')}</h1>
        {ready === 'failed' && <p role="alert">{t('handRoom.failed')}</p>}
        {ready === 'loading' && <p role="status">{t('handRoom.loading')}</p>}
        {live && <CameraPreview className="hand-room__preview" />}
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
          {live && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                depth.recentre();
              }}
            >
              <Move3d size={16} strokeWidth={1.75} aria-hidden="true" />
              {t('handRoom.recentre')}
            </button>
          )}
        </div>
        <p className="hand-panel__hint">{t(live ? 'handRoom.howHand' : 'handRoom.howMouse')}</p>
        <p className="hand-panel__hint">{t('handRoom.devOnly')}</p>
      </aside>
    </main>
  );
}
