import {
  Camera,
  CameraOff,
  Check,
  Circle,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { useT, type MessageKey } from '@/app/i18n';
import { useApplyTheme } from '@/app/theme/useApplyTheme';
import { ProgressBar } from '@/ui/ProgressBar';
import { handControl } from '../handControl';
import { useHandStore } from '../handStore';
import type { PlanItem } from './plan';
import {
  createRecorder,
  type Place,
  type Post,
  type Recorder,
  type SessionChoice,
} from './recorder';
import './record.css';

/** The dev server's save route (scripts/gestures/recorderPlugin.ts). */
const SAVE_URL = '/__simlab/gestures';

const post: Post = async (file, line) => {
  try {
    const res = await fetch(SAVE_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-simlab-dev': 'gestures',
        'x-simlab-file': file,
      },
      body: JSON.stringify(line),
    });
    const body = (await res.json()) as { nextN?: unknown; done?: unknown };
    return {
      status: res.status,
      ...(typeof body.nextN === 'number' ? { nextN: body.nextN } : {}),
      ...(Array.isArray(body.done) ? { done: body.done.map(String) } : {}),
    };
  } catch {
    return null;
  }
};

const PARTICIPANTS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9'] as const;
/** As the consent form says: two real sessions, one trial. */
const SESSIONS = { raw: [1, 2], pilot: [1] } as const;
const PLACES = ['raw', 'pilot'] as const;
const LIGHTING = ['bright', 'normal', 'dim'] as const;
const HANDS = ['right', 'left'] as const;

const promptKey = (item: PlanItem): MessageKey =>
  item.task === 'idle'
    ? `gestureRec.prompt.${item.label}`
    : item.task === 'pose'
      ? `gestureRec.prompt.pose.${item.label}`
      : `gestureRec.prompt.motion.${item.label}`;

/**
 * Dev builds only (`npm run dev`, `?dev=gestures`): records joint coordinates for the gesture
 * training. No picture, name or date is kept; see docs/GESTURE_DATA_CONSENT.md.
 */
export function RecordPage() {
  useApplyTheme();
  const t = useT();
  const [recorder] = useState(() => createRecorder({ hand: handControl(), post }));
  const step = useStore(recorder.store, (s) => s.step);
  const open = useStore(recorder.store, (s) => s.open);
  useEffect(() => recorder.attach(), [recorder]);

  return (
    <main className="gesture-rec" data-testid="simlab-gesture-recorder">
      <CameraBar showStart={step === 'camera' || step === 'record'} />
      <header className="gesture-rec__head">
        <h1>{t('gestureRec.title')}</h1>
        <p className="muted">{t('gestureRec.devOnly')}</p>
        <p className="gesture-rec__notice">{t('gestureRec.noImages')}</p>
      </header>
      {open && (
        <p className="gesture-rec__notice">
          {t('gestureRec.open', {
            place: t(`gestureRec.place.${open.place}`),
            participant: open.participant,
            session: open.session,
          })}
        </p>
      )}
      {step === 'consent' && <ConsentStep onStart={recorder.open} />}
      {step === 'camera' && <CameraStep recorder={recorder} />}
      {step === 'record' && <RecordStep recorder={recorder} />}
      {step === 'done' && <DoneStep recorder={recorder} />}
    </main>
  );
}

/** On every step: the "camera on" mark, the off button and the mirrored picture. */
function CameraBar({ showStart }: { showStart: boolean }) {
  const t = useT();
  const status = useHandStore((s) => s.status);
  const error = useHandStore((s) => s.error);
  const stream = useHandStore((s) => s.stream);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream) void el.play().catch(() => undefined);
    return () => {
      el.srcObject = null;
    };
  }, [stream]);

  const live = status === 'on';
  if (live || status === 'starting') {
    return (
      <section className="gesture-rec__camera">
        {live && (
          <video
            ref={video}
            className="gesture-rec__preview"
            muted
            playsInline
            aria-label={t('hand.previewLabel')}
          />
        )}
        <p className="gesture-rec__line" role="status">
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
      </section>
    );
  }
  if (!showStart) return null;
  return (
    <section className="gesture-rec__camera">
      {status === 'error' && <p role="alert">{t(`hand.error.${error ?? 'failed'}`)}</p>}
      <button
        type="button"
        className="btn btn--accent"
        onClick={() => {
          void handControl().start();
        }}
      >
        <Camera size={16} strokeWidth={1.75} aria-hidden="true" />
        {t('gestureRec.cameraOn')}
      </button>
    </section>
  );
}

function Choice({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="gesture-rec__field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
}

function ConsentStep({ onStart }: { onStart: Recorder['open'] }) {
  const t = useT();
  const [consent, setConsent] = useState(false);
  // Nothing is chosen beforehand: a code left as it was would add to another person's file.
  const [place, setPlace] = useState<Place>();
  const [choice, setChoice] = useState<Partial<SessionChoice>>({});
  const { participant, session, lighting, mainHand } = choice;
  const ready = consent && place && participant && session && lighting && mainHand;
  return (
    <form
      className="gesture-rec__card"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onStart({ participant, session, lighting, mainHand }, place);
      }}
    >
      <Choice label={t('gestureRec.place.label')}>
        {(id) => (
          <select
            id={id}
            value={place ?? ''}
            onChange={(e) => {
              setPlace(PLACES.find((p) => p === e.target.value));
              const others = { ...choice };
              delete others.session;
              setChoice(others);
            }}
          >
            <option value="" disabled>
              {t('gestureRec.choose')}
            </option>
            {PLACES.map((p) => (
              <option key={p} value={p}>
                {t(`gestureRec.place.${p}`)}
              </option>
            ))}
          </select>
        )}
      </Choice>
      <Choice label={t('gestureRec.participant')}>
        {(id) => (
          <select
            id={id}
            value={participant ?? ''}
            onChange={(e) => {
              // Another person: their own consent is asked for.
              setConsent(false);
              setChoice({ ...choice, participant: e.target.value });
            }}
          >
            <option value="" disabled>
              {t('gestureRec.choose')}
            </option>
            {PARTICIPANTS.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        )}
      </Choice>
      <Choice label={t('gestureRec.session')}>
        {(id) => (
          <select
            id={id}
            value={session ?? ''}
            onChange={(e) => {
              setChoice({ ...choice, session: Number(e.target.value) });
            }}
          >
            <option value="" disabled>
              {t('gestureRec.choose')}
            </option>
            {SESSIONS[place ?? 'raw'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        )}
      </Choice>
      <Choice label={t('gestureRec.lighting.label')}>
        {(id) => (
          <select
            id={id}
            value={lighting ?? ''}
            onChange={(e) => {
              const lighting = LIGHTING.find((l) => l === e.target.value);
              if (lighting) setChoice({ ...choice, lighting });
            }}
          >
            <option value="" disabled>
              {t('gestureRec.choose')}
            </option>
            {LIGHTING.map((l) => (
              <option key={l} value={l}>
                {t(`gestureRec.lighting.${l}`)}
              </option>
            ))}
          </select>
        )}
      </Choice>
      <Choice label={t('gestureRec.mainHand.label')}>
        {(id) => (
          <select
            id={id}
            value={mainHand ?? ''}
            onChange={(e) => {
              const mainHand = HANDS.find((h) => h === e.target.value);
              if (mainHand) setChoice({ ...choice, mainHand });
            }}
          >
            <option value="" disabled>
              {t('gestureRec.choose')}
            </option>
            {HANDS.map((h) => (
              <option key={h} value={h}>
                {t(`gestureRec.mainHand.${h}`)}
              </option>
            ))}
          </select>
        )}
      </Choice>
      <label className="gesture-rec__consent">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => {
            setConsent(e.target.checked);
          }}
        />
        {t('gestureRec.consent.label')}
      </label>
      {!consent && <p className="muted">{t('gestureRec.consent.required')}</p>}
      <button type="submit" className="btn btn--accent" disabled={!ready}>
        <Camera size={16} strokeWidth={1.75} aria-hidden="true" />
        {t('gestureRec.start')}
      </button>
    </form>
  );
}

function LiveChips({ recorder }: { recorder: Recorder }) {
  const t = useT();
  const live = useStore(recorder.store, (s) => s.live);
  return (
    <ul className="gesture-rec__chips">
      <li data-ok={live.hand}>
        {t(live.hand ? 'gestureRec.status.hand' : 'gestureRec.status.noHand')}
      </li>
      <li data-ok={live.arm}>
        {t(live.arm ? 'gestureRec.status.arm' : 'gestureRec.status.noArm')}
      </li>
      <li>{t('gestureRec.status.hz', { hz: live.hz })}</li>
    </ul>
  );
}

function CameraStep({ recorder }: { recorder: Recorder }) {
  const t = useT();
  const ready = useStore(recorder.store, (s) => s.live.ready);
  const header = useStore(recorder.store, (s) => s.header);
  return (
    <section className="gesture-rec__card">
      <p className="gesture-rec__text">{t('gestureRec.cameraHint')}</p>
      <LiveChips recorder={recorder} />
      {header === 'failed' && <p role="alert">{t('gestureRec.saveFailed')}</p>}
      {header === 'conflict' && <p role="alert">{t('gestureRec.conflict')}</p>}
      <div className="gesture-rec__actions">
        <button
          type="button"
          className="btn btn--accent"
          disabled={!ready || header === 'saving'}
          onClick={() => {
            void recorder.record();
          }}
        >
          <Circle size={16} strokeWidth={1.75} aria-hidden="true" />
          {t('gestureRec.next')}
        </button>
        <button type="button" className="btn" onClick={recorder.back}>
          {t('gestureRec.back')}
        </button>
      </div>
    </section>
  );
}

function RecordStep({ recorder }: { recorder: Recorder }) {
  const t = useT();
  const s = useStore(recorder.store);
  const on = useHandStore((h) => h.status === 'on');
  const item = s.plan[s.index];
  if (!item) return null;
  const busy = s.phase === 'countdown' || s.phase === 'running';
  return (
    <section className="gesture-rec__card">
      <p className="muted">{t('gestureRec.take', { n: s.index + 1, total: s.plan.length })}</p>
      <h2 className="gesture-rec__prompt">{t(promptKey(item))}</h2>
      {item.hand === 'other' && <p className="gesture-rec__text">{t('gestureRec.otherHand')}</p>}

      {/* Spoken politely: the count and "now" are the only things to follow during a take. */}
      <p className="gesture-rec__big" aria-live="polite">
        {s.phase === 'countdown' && t('gestureRec.countdown', { count: s.count })}
        {s.phase === 'running' && (item.cueMs === null || s.cue) && t('gestureRec.go')}
        {s.phase === 'running' && item.cueMs !== null && !s.cue && t('gestureRec.still')}
        {s.phase === 'saving' && t('gestureRec.saving')}
        {s.phase === 'paused' && t('gestureRec.paused')}
      </p>
      <ProgressBar value={(100 * s.elapsedMs) / item.durationMs} label={t('gestureRec.progress')} />
      <LiveChips recorder={recorder} />

      {s.resumed && <p role="alert">{t('gestureRec.resumed')}</p>}
      {s.abandoned && <p role="status">{t('gestureRec.abandoned')}</p>}
      {s.canRedo && busy && (
        <p className="gesture-rec__line">
          <Check size={16} strokeWidth={1.75} aria-hidden="true" />
          {t('gestureRec.saved')}
        </p>
      )}
      {s.phase === 'failed' && <p role="alert">{t('gestureRec.saveFailed')}</p>}
      {s.phase === 'conflict' && <p role="alert">{t('gestureRec.conflict')}</p>}
      {s.phase === 'changed' && <p role="alert">{t('gestureRec.changed')}</p>}

      <div className="gesture-rec__actions">
        {busy && (
          <button type="button" className="btn btn--accent" onClick={recorder.pause}>
            <Pause size={16} strokeWidth={1.75} aria-hidden="true" />
            {t('gestureRec.pause')}
          </button>
        )}
        {s.phase === 'paused' && (
          <button
            type="button"
            className="btn btn--accent"
            disabled={!on}
            onClick={recorder.resume}
          >
            <Play size={16} strokeWidth={1.75} aria-hidden="true" />
            {t('gestureRec.resume')}
          </button>
        )}
        {s.phase === 'failed' && (
          <button type="button" className="btn btn--accent" onClick={recorder.retry}>
            <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
            {t('gestureRec.retry')}
          </button>
        )}
        {s.canRedo && (busy || s.phase === 'paused') && (
          <button type="button" className="btn" onClick={recorder.redo}>
            <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
            {t('gestureRec.redo')}
          </button>
        )}
        <button
          type="button"
          className="btn"
          disabled={['saving', 'failed', 'changed'].includes(s.phase)}
          onClick={recorder.skip}
        >
          <SkipForward size={16} strokeWidth={1.75} aria-hidden="true" />
          {t('gestureRec.skip')}
        </button>
      </div>
    </section>
  );
}

function DoneStep({ recorder }: { recorder: Recorder }) {
  const t = useT();
  const { saved, redone, skipped, canRedo } = useStore(recorder.store);
  return (
    <section className="gesture-rec__card">
      <h2 className="gesture-rec__prompt">{t('gestureRec.done')}</h2>
      <p className="gesture-rec__text">{t('gestureRec.summary', { saved, redone, skipped })}</p>
      {canRedo && (
        <button type="button" className="btn" onClick={recorder.redo}>
          <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
          {t('gestureRec.redo')}
        </button>
      )}
    </section>
  );
}
