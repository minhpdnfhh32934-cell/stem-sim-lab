import { Lock, X } from 'lucide-react';
import { useCallback, useState, type ComponentProps } from 'react';
import { EmptyState } from '@/ui/EmptyState';
import { openTeacher, useTeacherStore } from '@/teacher/teacherStore';
import { OrbMark } from '@/teacher/orb/OrbMark';
import { ScreenScan } from './ScreenScan';
import { useChatStore } from './chatStore';
import { useT } from '@/app/i18n';
import { useLoaded, type Loaded } from '@/app/layout/useLoaded';
import { TEACHER_BLOCK_TEXT, useTeacherBlock } from '@/safety/safetyStore';
import type { ChatPanel } from './ChatPanel';
import './chat.css';

const panel: Loaded<ComponentProps<typeof ChatPanel>> = { Component: null };
const loadPanel = () => import('./ChatPanel').then((m) => m.ChatPanel);

export function ChatBubble() {
  const t = useT();
  const setIncludeScreen = useChatStore((s) => s.setIncludeScreen);
  const [open, setOpen] = useState(false);
  // Under 18 or on a phone AI Teacher stays closed (#246, plan #402): the bubble says why instead
  // of opening the chat.
  const locked = useTeacherBlock();
  // A question another screen wrote (askInBubble) opens the bubble; the panel takes the text.
  const asked = useTeacherStore((s) => s.bubbleDraft !== null);
  const [wasAsked, setWasAsked] = useState(false);
  if (asked !== wasAsked) {
    setWasAsked(asked);
    if (asked && !open) setOpen(true);
  }
  // The question goes too: asked again, it opens the bubble (and loads the chat) again.
  const withdraw = useCallback(() => {
    setOpen(false);
    useTeacherStore.setState({ bubbleDraft: null });
  }, []);
  // The chat's code loads the first time it is opened.
  const loaded = useLoaded(
    panel,
    open && locked === null,
    loadPanel,
    t('app.loadFailed'),
    withdraw,
  );
  const expand = () => {
    setIncludeScreen(false);
    setOpen(false);
    openTeacher();
  };
  return (
    <div className="chat-bubble-root">
      <ScreenScan />
      {open && locked !== null && (
        <section className="chat-panel chat-panel--compact" aria-label={t('chat.label')}>
          <header className="chat-panel__header">
            <strong>{t('chat.title')}</strong>
            <button
              type="button"
              className="chat-panel__icon-button"
              onClick={() => {
                setOpen(false);
              }}
              aria-label={t('chat.close')}
              data-back-close
            >
              <X size={18} />
            </button>
          </header>
          <EmptyState icon={Lock} title={t(TEACHER_BLOCK_TEXT[locked])} compact>
            <p>{t(locked === 'phone' ? 'ai.notOnPhoneHint' : 'safety.gate.minorNote')}</p>
          </EmptyState>
        </section>
      )}
      {open && locked === null && loaded && panel.Component && (
        <panel.Component
          compact
          onClose={() => {
            // Screen context is opt-in every time the bubble opens, also when a screen opens it.
            setIncludeScreen(false);
            setOpen(false);
          }}
          onExpand={expand}
        />
      )}
      {/* While the chat is open its own header has the close button. */}
      {!(open && (loaded || locked !== null)) && (
        <button
          type="button"
          className="chat-bubble"
          onClick={() => {
            // Screen context is opt-in every time the bubble opens.
            setIncludeScreen(false);
            setOpen(true);
          }}
          aria-expanded={false}
          aria-busy={open || undefined}
          aria-label={t('chat.title')}
          data-tip={t('chat.title')}
          data-tip-side="left"
        >
          <OrbMark className="chat-bubble__orb" />
        </button>
      )}
    </div>
  );
}
