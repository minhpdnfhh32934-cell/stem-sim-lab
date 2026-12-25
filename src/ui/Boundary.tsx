import { AlertTriangle } from 'lucide-react';
import { Component, type MouseEvent, type ReactNode } from 'react';
import { useT } from '@/app/i18n';
import { EmptyState } from './EmptyState';

interface Props {
  /** What is shown (the one on screen, not the one still loading); another one starts afresh. */
  of?: string | null | undefined;
  /** The whole window: nothing is left beside the message, so it offers to open SimLab again. */
  whole?: boolean;
  children: ReactNode;
}
interface State {
  of: Props['of'];
  failed: boolean;
  /** Tried again already: a code file that failed to load never comes back without a reload. */
  again: boolean;
}

/**
 * A part of the window that breaks says so in its own place, and the rest of the app goes on:
 * without it React takes the whole window away. It catches what React runs (rendering, effects,
 * `lazy()`), not an animation loop.
 */
export class Boundary extends Component<Props, State> {
  override state: State = { of: this.props.of, failed: false, again: false };

  static getDerivedStateFromProps(props: Props, state: State): State | null {
    return props.of === state.of ? null : { of: props.of, failed: false, again: false };
  }

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    // Still an error of the page: the console and the browser tests must see it.
    reportError(error);
  }

  private readonly retry = (e: MouseEvent<HTMLElement>) => {
    const place = e.currentTarget.closest<HTMLElement>('section, aside, main');
    this.setState({ failed: false, again: true }, () => {
      // The button is gone: the keyboard stays at this part, not at the top of the window.
      if (!place || document.activeElement !== document.body) return;
      place.tabIndex = -1;
      place.focus();
    });
  };

  override render() {
    if (!this.state.failed) return this.props.children;
    const { whole = false } = this.props;
    return <PartFailed whole={whole} onRetry={whole || this.state.again ? null : this.retry} />;
  }
}

function PartFailed({
  whole,
  onRetry,
}: {
  whole: boolean;
  onRetry: ((e: MouseEvent<HTMLElement>) => void) | null;
}) {
  const t = useT();
  return (
    <div className="part-failed" role="alert">
      <EmptyState icon={AlertTriangle}>
        <p>{t(whole ? 'app.windowFailed' : 'app.partFailed')}</p>
        <button
          type="button"
          className="btn"
          onClick={
            onRetry ??
            (() => {
              window.location.reload();
            })
          }
        >
          {t(onRetry ? 'app.retry' : 'app.reopen')}
        </button>
      </EmptyState>
    </div>
  );
}
