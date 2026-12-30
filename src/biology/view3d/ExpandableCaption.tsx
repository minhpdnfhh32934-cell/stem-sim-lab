/**
 * A 3D view's caption in one line that opens to the full text (what the picture shows and what in
 * it is illustration). Screen readers always get the full text.
 */
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useT } from '@/app/i18n';
import { IconButton } from '@/ui/IconButton';

export function ExpandableCaption({
  caption,
  summary,
  className = 'bio3d__caption',
}: {
  caption: ReactNode;
  /** The one line (default: that the picture is an illustration). */
  summary?: ReactNode;
  className?: string;
}) {
  const t = useT();
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  return (
    <p
      className={`${className} bio3d__caption--compact${expanded ? ' bio3d__caption--expanded' : ''}`}
    >
      <span className="bio3d__caption-text" aria-hidden="true">
        {expanded ? caption : (summary ?? t('sim3d.captionSummary.short'))}
      </span>
      <span id={id} className="sr-only">
        {caption}
      </span>
      <IconButton
        icon={expanded ? ChevronUp : ChevronDown}
        size="lg"
        className="bio3d__caption-toggle"
        label={t(expanded ? 'sim3d.placeCaption.showShort' : 'sim3d.placeCaption.showFull')}
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => {
          setExpanded((value) => !value);
        }}
      />
    </p>
  );
}
