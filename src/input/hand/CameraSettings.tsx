import { HandGrab, RefreshCw, ShieldCheck, Video } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/app/i18n';
import { useIsAndroid } from '@/app/android/platform';
import { SliderField } from '@/ui/SliderField';
import { SENSITIVITY, useHandStore } from './handStore';

interface Camera {
  id: string;
  label: string;
}

/** The cameras the browser lists; their names appear only after the camera was allowed once. */
async function listCameras(): Promise<Camera[]> {
  const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  if (typeof md?.enumerateDevices !== 'function') return [];
  const all = await md.enumerateDevices();
  return all
    .filter((d) => d.kind === 'videoinput' && d.deviceId !== '')
    .map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${String(i + 1)}` }));
}

/** Settings → "Camera và cử chỉ": which camera, the preview, how far the hand must move. */
export function CameraSettings() {
  const t = useT();
  const android = useIsAndroid();
  const deviceId = useHandStore((s) => s.deviceId);
  const preview = useHandStore((s) => s.preview);
  const sensitivity = useHandStore((s) => s.sensitivity);
  const { setDeviceId, setPreview, setSensitivity } = useHandStore.getState();
  const [cameras, setCameras] = useState<Camera[]>([]);

  const refresh = useCallback(() => {
    listCameras().then(setCameras, () => {
      setCameras([]);
    });
  }, []);
  useEffect(refresh, [refresh]);

  if (android) {
    return (
      <fieldset className="settings-group">
        <legend>
          <HandGrab size={15} strokeWidth={1.75} aria-hidden="true" />
          {t('settings.nav.camera')}
        </legend>
        <p className="muted">{t('hand.settings.android')}</p>
      </fieldset>
    );
  }

  const known = deviceId === null || cameras.some((c) => c.id === deviceId);
  return (
    <>
      <fieldset className="settings-group">
        <legend>
          <HandGrab size={15} strokeWidth={1.75} aria-hidden="true" />
          {t('hand.settings.howTitle')}
        </legend>
        <p className="muted">{t('hand.settings.howIntro')}</p>
        <ul className="hand-settings__gestures">
          <li>{t('hand.settings.howPinch')}</li>
          <li>{t('hand.settings.howMove')}</li>
          <li>{t('hand.settings.howRelease')}</li>
          <li>{t('hand.settings.howTwo')}</li>
        </ul>
        <p className="muted">{t('hand.settings.howIntervened')}</p>
      </fieldset>

      <fieldset className="settings-group">
        <legend>
          <Video size={15} strokeWidth={1.75} aria-hidden="true" />
          {t('hand.settings.cameraTitle')}
        </legend>
        <label className="ai-settings__field">
          <span>{t('hand.settings.camera')}</span>
          <select
            value={deviceId ?? ''}
            onChange={(e) => {
              setDeviceId(e.target.value === '' ? null : e.target.value);
            }}
          >
            <option value="">{t('hand.settings.cameraDefault')}</option>
            {cameras.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
            {!known && <option value={deviceId}>{t('hand.settings.cameraMissing')}</option>}
          </select>
        </label>
        <div className="settings-row">
          <button type="button" className="btn" onClick={refresh}>
            <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
            {t('hand.settings.findCameras')}
          </button>
        </div>
        <p className="muted">{t('hand.settings.cameraHint')}</p>
        <label className={`chat-toggle chat-settings__web${preview ? ' is-on' : ''}`}>
          <input
            type="checkbox"
            checked={preview}
            onChange={(e) => {
              setPreview(e.target.checked);
            }}
          />
          <span className="chat-toggle__track">
            <span />
          </span>
          <span>
            <strong>{t('hand.settings.preview')}</strong>
            <small>{t('hand.settings.previewHint')}</small>
          </span>
        </label>
        <SliderField
          label={t('hand.settings.sensitivity')}
          value={sensitivity}
          min={SENSITIVITY.min}
          max={SENSITIVITY.max}
          step={SENSITIVITY.step}
          onChange={setSensitivity}
        />
        <p className="muted">{t('hand.settings.sensitivityHint')}</p>
      </fieldset>

      <fieldset className="settings-group">
        <legend>
          <ShieldCheck size={15} strokeWidth={1.75} aria-hidden="true" />
          {t('hand.settings.privacyTitle')}
        </legend>
        <p className="muted">{t('hand.settings.privacy')}</p>
      </fieldset>
    </>
  );
}
