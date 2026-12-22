import { useT } from '@/app/i18n';
import { Skeleton } from '@/ui/Skeleton';

/** The stage while a lesson, its 3D view or the pictures of its place are still loading. */
export function StageSkeleton() {
  const t = useT();
  return <Skeleton label={t('stage.loading')} className="stage__skeleton" />;
}
