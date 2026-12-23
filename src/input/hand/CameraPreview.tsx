import { useEffect, useRef } from 'react';
import { useT } from '@/app/i18n';
import { handControl } from './handControl';
import { useHandStore } from './handStore';
import { drawSkeleton } from './skeleton';
import './CameraPreview.css';

/**
 * The camera's picture with the finger bones and arms the tracker found in it. `className` sizes
 * and mirrors it; `reach` adds the frame that stands for the whole stage, so that the person sees
 * where to hold the hands. Drawn from the joints in memory, nothing is kept.
 */
export function CameraPreview({ className, reach }: { className: string; reach?: boolean }) {
  const t = useT();
  const stream = useHandStore((s) => s.stream);
  const video = useRef<HTMLVideoElement>(null);
  const bones = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream) void el.play().catch(() => undefined);
    return () => {
      el.srcObject = null;
    };
  }, [stream]);

  useEffect(
    () =>
      handControl().tap((frame) => {
        const canvas = bones.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        const height = Math.round(canvas.width / frame.aspect);
        if (canvas.height !== height) canvas.height = height;
        const style = getComputedStyle(canvas);
        drawSkeleton(ctx, frame, {
          line: style.color,
          halo: style.getPropertyValue('--bg-stage'),
          ...(reach && { reach: style.getPropertyValue('--bg-stage') }),
        });
      }),
    [reach],
  );

  return (
    <div className={`hand-preview ${className}`}>
      <video ref={video} muted playsInline aria-label={t('hand.previewLabel')} />
      <canvas ref={bones} width={640} height={480} aria-hidden="true" />
    </div>
  );
}
