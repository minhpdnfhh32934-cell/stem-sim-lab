import { LifeBuoy, Phone } from 'lucide-react';
import { useId } from 'react';
import { useT } from '@/app/i18n';
import './safety.css';

/**
 * Shown instead of an AI answer when a problem shows signs of a crisis (the text is not sent
 * anywhere). Pilot students are mostly under 18: the child protection line 111 comes first.
 * Numbers: see docs/LEGAL_COMPLIANCE.md (checked 2026-10).
 * `doubtful` (`mayNeedSupport`): shown beside a question that is sent as usual, perhaps only a sum
 * about pills, so it says so, interrupts nobody and does not claim the text stayed here.
 */
export function CrisisCard({ doubtful = false }: { doubtful?: boolean }) {
  const t = useT();
  const title = useId();
  return (
    <section className="crisis" role={doubtful ? undefined : 'alert'} aria-labelledby={title}>
      <h3 id={title}>
        <LifeBuoy size={18} strokeWidth={1.75} aria-hidden="true" />
        {t(doubtful ? 'safety.crisis.maybeTitle' : 'safety.crisis.title')}
      </h3>
      <p>{t(doubtful ? 'safety.crisis.maybeBody' : 'safety.crisis.body')}</p>
      <ul>
        <li>
          <Phone size={14} strokeWidth={1.75} aria-hidden="true" />
          {t('safety.crisis.ngayMai')}
        </li>
        <li>
          <Phone size={14} strokeWidth={1.75} aria-hidden="true" />
          {t('safety.crisis.emergency')}
        </li>
      </ul>
      <p className="muted small">
        {t(doubtful ? 'safety.crisis.maybeNote' : 'safety.crisis.note')}
      </p>
    </section>
  );
}
