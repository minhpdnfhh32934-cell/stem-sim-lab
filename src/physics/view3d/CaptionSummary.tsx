import { useT } from '@/app/i18n';

/** One short, localized line shown until a physics 3D caption is expanded. */
export function PhysicsCaptionSummary({ place = false }: { place?: boolean }) {
  const t = useT();
  return t(place ? 'sim3d.captionSummary.place' : 'sim3d.captionSummary.general');
}
