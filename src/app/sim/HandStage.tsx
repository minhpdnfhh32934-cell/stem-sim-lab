import { CameraOff, HandGrab, Settings, Video, VideoOff } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { useT, type MessageKey } from '@/app/i18n';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { CameraPreview } from '@/input/hand/CameraPreview';
import { handControl } from '@/input/hand/handControl';
import { useHandStore } from '@/input/hand/handStore';
import type { HandPose } from '@/input/hand/types';
import { IconButton } from '@/ui/IconButton';

/** The stage toolbar's "Dùng tay" switch. */
export function HandToggle({ disabled }: { disabled: boolean }) {
  const t = useT();
  const status = useHandStore((s) => s.status);
  const on = status === 'on' || status === 'starting';
  // One name and a pressed state (aria-pressed), never a name that flips with the state.
  const label = t('hand.start');
  return (
    <IconButton
      icon={HandGrab}
      label={disabled ? `${label} — ${t('stage.toolUnavailable')}` : label}
      tooltipSide="right"
      active={on}
      disabled={disabled}
      onClick={() => {
        if (on) handControl().stop();
        else void handControl().start(2);
      }}
    />
  );
}

const POSE_KEY: Record<HandPose, MessageKey> = {
  pinch: 'hand.pose.pinch',
  grab: 'hand.pose.grab',
  point: 'hand.pose.point',
  open: 'hand.pose.open',
  none: 'hand.pose.none',
};

/**
 * While the camera is on: the "camera on" mark, the off button (a full-size target), what the
 * hand is doing and the small mirrored picture. Unmounting it (another lesson, the 3D view,
 * leaving the lab, closing SimLab 3D) turns the camera off. `game`: over SimLab 3D, where the hands
 * do something else (its own start and words, no hand seen included) and the app's settings are out
 * of reach; `small`: the mark, the off button and the hint only (a panel of the game is open);
 * `hint` null: none, `children` say it (the game's practice).
 */
export function HandPanel({
  game,
  children,
}: {
  game?: { start: () => void; hint: string | null; small: boolean };
  children?: ReactNode;
}) {
  const t = useT();
  const status = useHandStore((s) => s.status);
  const error = useHandStore((s) => s.error);
  const stream = useHandStore((s) => s.stream);
  const preview = useHandStore((s) => s.preview);
  const poses = useHandStore((s) => s.poses);
  const slowed = useHandStore((s) => s.slowed);
  const setPreview = useHandStore((s) => s.setPreview);

  useEffect(
    () => () => {
      handControl().stop();
      useHandStore.setState({ status: 'off', error: null });
    },
    [],
  );

  if (status === 'off') return null;

  if (status === 'error') {
    return (
      <div className="hand-panel" role="alert">
        <p className="hand-panel__line">
          <CameraOff size={16} strokeWidth={1.75} aria-hidden="true" />
          {t(
            game && error === 'noCamera' ? 'game.hand.noCamera' : `hand.error.${error ?? 'failed'}`,
          )}
        </p>
        <div className="hand-panel__actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (game) game.start();
              else void handControl().start(2);
            }}
          >
            {t('hand.retry')}
          </button>
          {!game && (
            <IconButton
              icon={Settings}
              label={t('hand.openSettings')}
              onClick={() => {
                useWorkspaceStore.getState().openSettingsAt('camera');
              }}
            />
          )}
          <button
            type="button"
            className="btn"
            onClick={() => {
              useHandStore.setState({ status: 'off', error: null });
            }}
          >
            {t('hand.dismiss')}
          </button>
        </div>
      </div>
    );
  }

  const live = status === 'on';
  return (
    <div className="hand-panel" aria-label={t('hand.panel')}>
      {live && preview && stream && !game?.small && (
        <CameraPreview className="hand-panel__preview" reach={!game} />
      )}
      <p className="hand-panel__line" role="status">
        <span className="hand-panel__dot" data-live={live} aria-hidden="true" />
        {t(live ? 'hand.on' : 'hand.starting')}
      </p>
      {live && game?.hint !== null && (
        <p className="hand-panel__hint">
          {game
            ? game.hint
            : poses.length === 0
              ? t('hand.noHand')
              : // Both hands the same: said once.
                [...new Set(poses)].map((pose) => t(POSE_KEY[pose])).join(' ')}
        </p>
      )}
      {/* The lessons say it in the status bar, which the game covers. */}
      {game && !game.small && slowed && <p className="hand-panel__hint">{t('hand.slowed')}</p>}
      {live && !game?.small && children}
      <div className="hand-panel__actions">
        <button
          type="button"
          className="btn btn--danger"
          onClick={() => {
            handControl().stop();
          }}
        >
          <VideoOff size={16} strokeWidth={1.75} aria-hidden="true" />
          {t('hand.stop')}
        </button>
        {live && (
          <IconButton
            icon={Video}
            label={t('hand.showPreview')}
            active={preview}
            onClick={() => {
              setPreview(!preview);
            }}
          />
        )}
      </div>
    </div>
  );
}
