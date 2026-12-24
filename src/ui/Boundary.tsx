import { AlertTriangle } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { useT } from '@/app/i18n';
import { EmptyState } from './EmptyState';

interface Props {
  /** What is shown; another one (the next lesson) starts afresh. */
  of?: string | null | undefined;
  children: ReactNode;
}

/**
 * A part of the window that breaks says so in its own place, and the rest of the app goes on:
 * without it React takes the whole window away.
 */
export class Boundary extends Component<Props, { of: Props['of']; failed: boolean }> {
  override state = { of: this.props.of, failed: false };

  static getDerivedStateFromProps(props: Props, state: { of: Props['of'] }) {
    return props.of === state.of ? null : { of: props.of, failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    // Still an error of the page: the console and the browser tests must see it.
    reportError(error);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <PartFailed
        onRetry={() => {
          this.setState({ failed: false });
        }}
      />
    );
  }
}

function PartFailed({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <div className="part-failed" role="alert">
      <EmptyState icon={AlertTriangle}>
        <p>{t('app.partFailed')}</p>
        <button type="button" className="btn" onClick={onRetry}>
          {t('app.retry')}
        </button>
      </EmptyState>
    </div>
  );
}
