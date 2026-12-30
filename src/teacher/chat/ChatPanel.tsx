import {
  Bot,
  CircleAlert,
  RotateCcw,
  FlaskConical,
  LoaderCircle,
  Settings2,
  Square,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useWorkspaceStore, type SettingsSection } from '@/app/workspaceStore';
import { useChatStore, type ChatMessageRecord } from './chatStore';
import { ChatComposer, type QuickAction } from './ChatComposer';
import { ChatHeader } from './ChatHeader';
import { CrisisCard } from '@/safety/CrisisCard';
import { mayNeedSupport } from '@/safety/moderation';
import { ChatMessageView } from './ChatMessageView';
import { ChatNotices } from './ChatNotices';
import { MessageBody } from './MessageBody';
import { useChatVoice } from './useChatVoice';
import { useBoardStore } from '@/teacher/board/boardStore';
import {
  askable,
  asksInWords,
  selectionExcerpt,
  type BoardSelection,
} from '@/teacher/board/selection';
import { BOARD_ASK_EVENT } from '@/teacher/board/boardAsk';
import { stopSpeaking } from '@/teacher/voice/speak';
import {
  AnswerStopped,
  TeacherError,
  askTeacher,
  questionBlock,
  type ReplyMetadata,
} from './chatService';
import { useTeacherStore } from '@/teacher/teacherStore';
import { CONTINUE_PROMPT, answersPicture, asksAboutPicture, joinContinuation } from './memory';
import { cx } from '@/ui/cx';
import { dismissToast, toast } from '@/ui/toast';
import { useT, type MessageKey } from '@/app/i18n';
import { engineKind, useAnalysisEngine } from '@/app/ai/engineChoice';
import { openTopic, useOpenTopic } from '@/app/topics';
import { latestTopic } from './topicLink';
import { usePictureReader } from './pictureReader';

/**
 * What went wrong with the last answer: the learner's sentence, the Settings page that helps,
 * and "Hỏi lại" when asking again may work (one click, one new request — never automatic).
 */
interface ChatFailure {
  text: string;
  section: SettingsSection | null;
  /** What "Hỏi lại" asks again (null: asking again would not help). */
  retry: RetryAsk | null;
  /** The question was not sent (a phone number in it), and may be a cry for help. */
  support?: boolean;
}
/** A failed question (it has no answer) or a failed "Viết tiếp" of an answer. */
type RetryAsk =
  | { kind: 'ask'; id: string; shown: string; prompt: string | undefined; options: SubmitOptions }
  | { kind: 'continue'; id: string };

/** How a question is sent, besides its text. */
interface SubmitOptions {
  /**
   * Sent by a quick button ("Giải thích lại", "Chậm hơn"…): a request about the last answer,
   * never an answer to the teacher's check question (turnKind). Said by the caller, never guessed
   * from the instruction it sends.
   */
  quickAction?: boolean;
  /** About part of the board the learner circled ("Khoanh để hỏi"): answered in the chat. */
  selection?: BoardSelection;
}

export function ChatPanel({
  compact = false,
  showScreenContext = true,
  teacherPage = false,
  onClose,
  onExpand,
  onComposingChange,
}: {
  compact?: boolean;
  showScreenContext?: boolean;
  teacherPage?: boolean;
  onClose?: () => void;
  onExpand?: () => void;
  /** A question is being typed (the box has the focus and some text), or no longer is. */
  onComposingChange?: (typing: boolean) => void;
}) {
  const t = useT();
  const locale = useSettingsStore((s) => s.locale);
  const openSettingsAt = useWorkspaceStore((s) => s.openSettingsAt);
  const [noApi, setNoApi] = useState(false);
  const chat = useChatStore();
  // The engine that will really answer (a pre-selected Gemma without a model → the API; a chosen
  // local runtime stays local, also before one is picked).
  const chosenEngine = useAnalysisEngine();
  const engine = engineKind(chosenEngine);
  const [draft, setDraft] = useState(() => useTeacherStore.getState().unsent);
  /** The question put into the box, not typed here: only the learner's own send sends it. */
  const [kept, setKept] = useState(draft);
  useEffect(() => {
    useTeacherStore.setState({ unsent: draft });
  }, [draft]);
  const [inBox, setInBox] = useState(false);
  const composing = inBox && draft.trim() !== '';
  useEffect(() => {
    onComposingChange?.(composing);
  }, [composing, onComposingChange]);
  // What the learner circled on the board, when a question can carry it (the board layout of the
  // teacher page; readable text, or a picture for an AI on this computer that reads pictures).
  const pictureReader = usePictureReader(chosenEngine);
  const circled = useBoardStore((s) => s.selection);
  // On the board the lesson reads itself sentence by sentence, in step with the pen (Whiteboard).
  // `board` asks the AI for a board lesson; who reads an answer is decided when it arrives
  // (`boardOwnsVoice` in useChatVoice), because the learner may switch layouts while it answers.
  const board = useTeacherStore((s) => teacherPage && s.layout === 'board');
  const { quietBeforeAsking, readAloud, unread } = useChatVoice(teacherPage);
  const [busy, setLocalBusy] = useState(false);
  const setBusy = (value: boolean) => {
    setLocalBusy(value);
    useChatStore.setState({ answering: value });
  };
  const [error, setError] = useState<ChatFailure | null>(null);
  /** The on-device answer as it is being written (null when nothing is streaming). */
  const [streaming, setStreaming] = useState<string | null>(null);
  const messagesEnd = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const node = messagesEnd.current;
    if (node?.scrollIntoView) node.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [chat.messages, busy, error, streaming]);

  // A question another screen wrote for the learner (openTeacherWithQuestion, e.g. "Hỏi thầy về
  // bộ phận này" in the 3D mitosis view; askInBubble for the bubble, e.g. "Hỏi thầy" in Science
  // Studio): put into this panel's box once, never sent here.
  // The learner reads it, may change it, and presses send. The box takes it while rendering (a
  // change of the store's value), then the store forgets it so it is not offered twice.
  const offered = useTeacherStore((s) => (teacherPage ? s.draft : s.bubbleDraft));
  const [lastOffered, setLastOffered] = useState<string | null>(null);
  if (offered !== lastOffered) {
    setLastOffered(offered);
    if (offered !== null) {
      setDraft(offered);
      setKept(offered);
    }
  }
  useEffect(() => {
    if (offered === null) return;
    useTeacherStore.setState(teacherPage ? { draft: null } : { bubbleDraft: null });
    input.current?.focus();
  }, [offered, teacherPage]);

  /**
   * "Dừng": one controller per answer, reachable from any open panel through the store (the
   * bubble may have asked before the learner expanded it). A stopped answer leaves no message,
   * only the app's line saying it was stopped.
   */
  const startAnswer = () => {
    const controller = new AbortController();
    const stop = () => {
      controller.abort();
    };
    useChatStore.setState({ stopAnswer: stop, stopped: false });
    return { controller, stop };
  };
  /** True when the answer ended because the learner stopped it (no error is shown then). */
  const endAnswer = (answer: ReturnType<typeof startAnswer>, e?: unknown): boolean => {
    const stopped =
      e !== undefined && (e instanceof AnswerStopped || answer.controller.signal.aborted);
    useChatStore.setState((s) => ({
      // Only this answer's "Dừng" is removed (another panel may have started a newer one).
      stopAnswer: s.stopAnswer === answer.stop ? null : s.stopAnswer,
      stopped,
    }));
    return stopped;
  };

  /** The failure to show; "Hỏi lại" is offered only when asking again may work. */
  const failureOf = (e: unknown, again: RetryAsk): ChatFailure => ({
    text: e instanceof Error ? e.message : String(e),
    section: e instanceof TeacherError ? e.section : null,
    retry: e instanceof TeacherError && e.retry ? again : null,
  });

  /**
   * Sends a question. `prompt` is what the AI receives when it differs from what the learner
   * sees (the quick buttons show "Chậm hơn" but send a full instruction). With a selection, the
   * question is about that part of the board: the answer is an aside (chat and voice), and the
   * board keeps its lesson.
   */
  const submit = async (text = draft, prompt?: string, options: SubmitOptions = {}) => {
    const shown = text.trim();
    const question = (prompt ?? shown).trim();
    // Another panel (the bubble before "Mở rộng") may still be answering: a second answer would
    // take over its "Dừng", so the first one could no longer be stopped.
    if (!question || busy || useChatStore.getState().answering) return;
    // A question the input check blocks is never put in the chat: it would be sent later as
    // history and saved with the conversation. It stays in the box, so it can be changed.
    const blocked = questionBlock(question, locale);
    if (blocked) {
      setError({
        text: blocked.message,
        section: null,
        retry: null,
        // A clear cry has its own answer.
        support: blocked.message !== t('chat.errors.crisis') && mayNeedSupport(question),
      });
      return;
    }
    quietBeforeAsking();
    // Busy at once (in the store too): a second click or Enter while the picture below is made
    // would otherwise send the same question twice.
    setBusy(true);
    const selection = options.selection;
    // A part of the board without text that no AI here reads is asked about in the learner's own
    // words: no picture is made, only the steps around it go with the question.
    const inWords = asksInWords(selection ?? null, pictureReader !== null);
    // A part of the board without text goes as a picture, only to an AI on this computer that
    // reads pictures (pictureReader.ts); the picture is made before anything is sent.
    let image: ArrayBuffer | undefined;
    if (selection?.status === 'picture' && !inWords) {
      const made = await import('@/teacher/board/selectionImage')
        .then(({ selectionPicture }) =>
          selectionPicture(selection, useBoardStore.getState().strokes),
        )
        .catch(() => null);
      if (!made) {
        setBusy(false);
        setError({ text: t('chat.errors.boardPicture'), section: null, retry: null });
        return;
      }
      image = made;
    }
    setError(null);
    const userMessage: ChatMessageRecord = {
      id: crypto.randomUUID(),
      role: 'user',
      content: shown,
      ...(prompt ? { prompt: question } : {}),
      ...(selection
        ? {
            boardRef: {
              face: selection.face,
              ids: selection.hits.map((h) => h.id),
              excerpt: selectionExcerpt(selection),
              ...(inWords ? { inWords: true as const } : {}),
            },
          }
        : {}),
    };
    // Read now, not from the last render: "Hỏi lại" may run right after taking the failed
    // question back.
    const prior = useChatStore.getState().messages;
    // "Xóa cuộc trò chuyện" while this is answered: the answer belongs to the cleared one.
    const epoch = useChatStore.getState().epoch;
    const cleared = () => useChatStore.getState().epoch !== epoch;
    chat.addMessage(userMessage);
    // Only what was sent leaves the box: a chip's or the board's question keeps the typed one.
    setDraft((typed) => (prompt === undefined && typed.trim() === shown ? '' : typed));
    const answer = startAnswer();
    const controller = answer.controller;
    try {
      const result = await askTeacher(question, locale, prior, {
        includeScreen: showScreenContext && chat.includeScreen,
        think: chat.thinkEnabled,
        // A question about part of the board is answered in the chat, never as a new lesson.
        board: board && !selection,
        signal: controller.signal,
        quickAction: options.quickAction === true,
        onPartial: (text) => {
          if (!controller.signal.aborted) setStreaming(text || null);
        },
        ...(selection
          ? {
              boardSelection: {
                selection,
                ...(image ? { image } : {}),
                ...(inWords ? { inWords: true } : {}),
              },
            }
          : {}),
      });
      if (cleared()) {
        endAnswer(answer);
        return;
      }
      const meta = result.metadata;
      const answerId = crypto.randomUUID();
      chat.addMessage({
        id: answerId,
        role: 'assistant',
        content: result.content,
        model: meta.model,
        ...(meta.checkedBy ? { checkedBy: meta.checkedBy } : {}),
        ...(meta.reviewSkipped ? { reviewSkipped: meta.reviewSkipped } : {}),
        ...(meta.fallback ? { fallback: true } : {}),
        ...(meta.references.length ? { references: meta.references } : {}),
        ...(meta.facts.length ? { facts: meta.facts } : {}),
        ...(result.truncated ? { truncated: true } : {}),
        ...(meta.missingData ? { missingData: true } : {}),
        // Always set, even empty: an answer without the field (older versions) was never checked
        // and its numbers are not taken as given later (chatService.givenNumbers).
        unverifiedNumbers: meta.unverifiedNumbers,
        mode: selection ? 'aside' : board ? 'board' : 'talk',
      });
      endAnswer(answer);
      readAloud(
        result.content,
        answerId,
        selection !== undefined,
        asksAboutPicture(userMessage) || meta.reviewSkipped === 'picture',
      );
    } catch (e) {
      if (cleared()) {
        // Stopped by the clear: no error and no "đã dừng" line in the new, empty conversation.
        endAnswer(answer);
        return;
      }
      if (!endAnswer(answer, e)) {
        setError(failureOf(e, { kind: 'ask', id: userMessage.id, shown, prompt, options }));
      }
    } finally {
      setStreaming(null);
      setBusy(false);
      input.current?.focus();
    }
  };

  /** "Viết tiếp": asks for the rest of an answer that stopped at the output limit. */
  const continueAnswer = async (message: ChatMessageRecord) => {
    if (busy || useChatStore.getState().answering) return;
    quietBeforeAsking();
    setError(null);
    setBusy(true);
    const answer = startAnswer();
    const controller = answer.controller;
    const epoch = useChatStore.getState().epoch;
    const cleared = () => useChatStore.getState().epoch !== epoch;
    try {
      const messages = useChatStore.getState().messages;
      const index = messages.findIndex((m) => m.id === message.id);
      const upto = messages.slice(0, index + 1);
      // The rest of an answer about a circled picture stays on this computer like its start.
      const staysHere = answersPicture(messages, index) || message.reviewSkipped === 'picture';
      const result = await askTeacher(CONTINUE_PROMPT[locale], locale, upto, {
        includeScreen: showScreenContext && chat.includeScreen,
        think: false,
        continues: true,
        // The rest of a reviewed answer, or any while Think is on, goes to the answering
        // provider only, never to the quota fallback (Settings → "Dữ liệu của em đi đâu?").
        noFallback: useChatStore.getState().thinkEnabled || message.checkedBy !== undefined,
        // The rest of an answer about part of the board stays a chat answer.
        board: board && message.mode !== 'aside',
        signal: controller.signal,
        // The rest shows as it is written, like any answer (machine B's sweep 19/11: 15–21 s of
        // "đang suy nghĩ" before it all came at once).
        onPartial: (text) => {
          if (!controller.signal.aborted) setStreaming(text || null);
        },
      });
      if (cleared()) {
        endAnswer(answer);
        return;
      }
      // An answer saved before the check existed stays unchecked as a whole (it is checked again
      // when it is used as history); otherwise both parts' lists are kept.
      const unverified = message.unverifiedNumbers && [
        ...new Set([...message.unverifiedNumbers, ...result.metadata.unverifiedNumbers]),
      ];
      chat.updateMessage(message.id, {
        content: joinContinuation(message.content, result.content),
        truncated: result.truncated,
        ...(unverified ? { unverifiedNumbers: unverified } : {}),
        // The rest is written without Think: a reviewed answer says its new part was not.
        ...(message.checkedBy ? { continuedUnreviewed: true } : {}),
        ...continuationLabel(message, result.metadata),
      });
      endAnswer(answer);
      readAloud(result.content, message.id, message.mode === 'aside', staysHere);
    } catch (e) {
      if (cleared()) {
        endAnswer(answer);
        return;
      }
      if (!endAnswer(answer, e)) {
        setError(failureOf(e, { kind: 'continue', id: message.id }));
      }
    } finally {
      setStreaming(null);
      setBusy(false);
    }
  };

  // One function for good, so that a streamed piece does not draw every message again; it runs the
  // latest render's `continueAnswer`.
  const continueLatest = useRef(continueAnswer);
  useEffect(() => {
    continueLatest.current = continueAnswer;
  });
  const onContinue = useCallback((m: ChatMessageRecord) => void continueLatest.current(m), []);

  /**
   * "Hỏi lại" (the learner's click; never automatic): a failed question, which has no answer, is
   * taken back and asked once more, so the conversation does not show it twice; a failed
   * "Viết tiếp" is tried once more.
   */
  const askAgain = (retry: RetryAsk) => {
    const { messages } = useChatStore.getState();
    if (retry.kind === 'continue') {
      const message = messages.find((m) => m.id === retry.id);
      if (message) void continueAnswer(message);
      return;
    }
    if (messages.at(-1)?.id === retry.id)
      useChatStore.setState({ messages: messages.slice(0, -1) });
    void submit(retry.shown, retry.prompt, retry.options);
  };
  const lastMessage = chat.messages[chat.messages.length - 1];
  // Under the latest question that may be a cry for help; the question is sent and answered.
  const support = useMemo(
    () => chat.messages.findLast((m) => m.role === 'user' && mayNeedSupport(m.content)),
    [chat.messages],
  );
  // "Viết tiếp" belongs to the lesson's answer even after questions about the board (asides).
  const lastLessonAnswer = chat.messages.findLast(
    (m) => m.role === 'assistant' && m.mode !== 'aside',
  );
  /** The circled part a question carries now (the chip above the box), or undefined. */
  const boardAsk =
    teacherPage &&
    board &&
    circled &&
    (askable(circled, pictureReader !== null) || asksInWords(circled, pictureReader !== null))
      ? circled
      : undefined;
  const withBoard = boardAsk !== undefined;
  // A picture no AI here reads: asked about in the learner's own words only.
  const boardInWords = asksInWords(boardAsk ?? null, pictureReader !== null);
  // "Hỏi thầy chỗ này" on the board (BOARD_ASK_EVENT): the draft, or the default question, about
  // what was circled. One listener at a time (React StrictMode mounts effects twice in
  // development); it calls the latest render's question so it never sends a stale draft.
  const askAboutBoard = useRef<() => void>(() => undefined);
  useEffect(() => {
    askAboutBoard.current = () => {
      // A picture no AI here reads needs the learner's own words (the default question would ask
      // about nothing the AI receives).
      const own = draft === kept ? '' : draft.trim();
      if (!boardAsk || (boardInWords && !own)) return;
      void submit(own || t('board.ask.defaultQuestion'), undefined, {
        selection: boardAsk,
      });
    };
  });
  useEffect(() => {
    if (!teacherPage) return;
    const onAsk = () => {
      askAboutBoard.current();
    };
    window.addEventListener(BOARD_ASK_EVENT, onAsk);
    return () => {
      window.removeEventListener(BOARD_ASK_EVENT, onAsk);
    };
  }, [teacherPage]);
  /** "Xóa cuộc trò chuyện". An answer being written belongs to this conversation: it stops with it. */
  const clearConversation = () => {
    useChatStore.getState().stopAnswer?.();
    stopSpeaking();
    const { messages, summary, summarySkip } = useChatStore.getState();
    chat.clearMessages();
    useChatStore.setState({ stopped: false });
    setError(null);
    if (messages.length === 0) return;
    // One click must not lose a conversation: "Hoàn tác" brings it back while nothing new was asked.
    const UNDO_MS = 8000;
    const id = toast(t('chat.cleared'), 'info', UNDO_MS, {
      label: t('chat.undoClear'),
      run: () => {
        if (useChatStore.getState().messages.length === 0)
          useChatStore.setState({ messages, summary, summarySkip });
      },
    });
    // A new question ends the offer: the button goes rather than do nothing (sweep 19/11).
    const stop = useChatStore.subscribe((s) => {
      if (s.messages.length > 0) {
        dismissToast(id);
        stop();
      }
    });
    window.setTimeout(stop, UNDO_MS);
  };
  const hasAnswer = chat.messages.some((m) => m.role === 'assistant');
  // The simulation the last question names (audit EDU-03): found in the catalog, not by the AI.
  const activeTopic = useOpenTopic();
  // The latest question's topic: a short reply ("Ở kì giữa ạ.") keeps the link of the question
  // it follows; an unrelated new question drops it.
  const simLink = hasAnswer ? latestTopic(chat.messages, locale) : null;
  // A question may still be answered by another panel (the bubble before "Mở rộng").
  const answering = useChatStore((s) => s.answering);
  const pending = busy || answering;
  const stopped = useChatStore((s) => s.stopped);

  /** The typed question, with the circled part when the chip is there. */
  const submitDraft = () => {
    void submit(draft, undefined, boardAsk ? { selection: boardAsk } : {});
  };
  // A quick button: shown as the short label, sent as a full instruction (a bare "Chậm hơn" was
  // misread by small models).
  const quickAction = (key: QuickAction) => {
    void submit(
      t(`teacher.chips.${key}` as MessageKey),
      t(`teacher.chipPrompts.${key}` as MessageKey),
      { quickAction: true, ...(boardAsk ? { selection: boardAsk } : {}) },
    );
  };

  // A question about a picture of the circled area is never reviewed online (askTeacher), and a
  // question about the circled board is never looked up on Wikipedia.
  const pictureAsk = boardAsk?.status === 'picture' && !boardInWords;
  const withScreen = showScreenContext && chat.includeScreen;
  return (
    <section
      className={cx('chat-panel', compact && 'chat-panel--compact')}
      aria-label={t('chat.label')}
    >
      <ChatHeader
        teacherPage={teacherPage}
        engine={engine}
        compact={compact}
        onClear={clearConversation}
        onExpand={onExpand}
        onClose={onClose}
      />

      {showScreenContext && (
        <div className="chat-panel__toolbar">
          <label
            className={cx('chat-toggle', chat.includeScreen && 'is-on')}
            title={t('chat.contextHint')}
          >
            <input
              type="checkbox"
              checked={chat.includeScreen}
              onChange={(e) => {
                if (e.target.checked) window.dispatchEvent(new Event('stemsim:screen-scan'));
                chat.setIncludeScreen(e.target.checked);
              }}
            />
            <span className="chat-toggle__track">
              <span />
            </span>
            <span>{t('chat.contextToggle')}</span>
          </label>
        </div>
      )}

      <ChatNotices
        chosenEngine={chosenEngine}
        withScreen={withScreen}
        withBoard={withBoard}
        pictureAsk={pictureAsk}
        onNoApi={setNoApi}
      />

      <div className="chat-panel__messages" aria-live="polite" aria-relevant="additions text">
        {chat.messages.length === 0 && noApi ? (
          // Not connected (#205 B5): how to start, not suggestions that cannot be answered yet.
          <div className="chat-panel__welcome">
            <div className="chat-panel__welcome-icon">
              <Bot size={27} />
            </div>
            <h2>{t('chat.connectTitle')}</h2>
            <p>{t('chat.connectBody')}</p>
            <button
              type="button"
              className="btn btn--accent"
              onClick={() => {
                openSettingsAt('ai');
              }}
            >
              <Settings2 size={16} aria-hidden="true" /> {t('chat.connect')}
            </button>
          </div>
        ) : chat.messages.length === 0 ? (
          <div className="chat-panel__welcome">
            <div className="chat-panel__welcome-icon">
              <Bot size={27} />
            </div>
            <h2>{t('chat.welcomeTitle')}</h2>
            <p>{t(showScreenContext ? 'chat.welcomeBody' : 'chat.welcomeBodyTeacher')}</p>
            <div className="chat-panel__starters">
              {(['one', 'two', 'three'] as const).map((key) => {
                const item = t(`chat.starters.${key}`);
                return (
                  <button key={key} type="button" onClick={() => void submit(item)}>
                    {item}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          chat.messages.map((message, index) => (
            <Fragment key={message.id}>
              <ChatMessageView
                message={message}
                index={index}
                messages={chat.messages}
                canContinue={message === lastMessage || message === lastLessonAnswer}
                unread={unread.includes(message.id)}
                busy={busy}
                engine={engine}
                onContinue={onContinue}
              />
              {message === support && !error?.support && <CrisisCard doubtful />}
            </Fragment>
          ))
        )}
        {busy && streaming !== null && (
          // Text being written (on this computer, or streamed by an online provider), laid out as
          // it comes: headings, lists and every formula already closed; one still open stays as
          // typed until its closing "$". It is provisional: never stored, read aloud or taught on
          // the board; if the answer fails, it goes. Screen readers hear the finished answer only.
          <div className="chat-message chat-message--assistant chat-message--streaming">
            <span className="chat-message__avatar">
              <Bot size={15} />
            </span>
            <div className="chat-message__body">
              <span className="sr-only">{t('chat.thinking')}</span>
              <div className="chat-message__live" aria-hidden="true">
                {streaming.trim() ? (
                  <MessageBody content={streaming} />
                ) : (
                  <span className="chat-message__caret" />
                )}
              </div>
            </div>
          </div>
        )}
        {busy && streaming === null && (
          <div className="chat-message chat-message--assistant">
            <span className="chat-message__avatar">
              <Bot size={15} />
            </span>
            <div className="chat-message__body chat-message__thinking">
              <LoaderCircle size={16} className="spin" />{' '}
              {chat.thinkEnabled ? t('chat.reviewing') : t('chat.thinking')}
            </div>
          </div>
        )}
        {error && (
          <div className="chat-panel__error" role="alert">
            <CircleAlert size={15} />
            <span className="chat-panel__error-text">{error.text}</span>
            {(error.retry || error.section) && (
              <span className="chat-panel__error-actions">
                {error.retry && (
                  <button
                    type="button"
                    className="btn btn--small"
                    disabled={pending}
                    onClick={() => {
                      if (error.retry) askAgain(error.retry);
                    }}
                  >
                    <RotateCcw size={14} aria-hidden="true" /> {t('chat.retry')}
                  </button>
                )}
                {error.section && (
                  <button
                    type="button"
                    className="btn btn--small"
                    onClick={() => {
                      if (error.section) openSettingsAt(error.section);
                    }}
                  >
                    <Settings2 size={14} aria-hidden="true" /> {t('chat.settings')}
                  </button>
                )}
              </span>
            )}
          </div>
        )}
        {error?.support && <CrisisCard doubtful />}
        {stopped && !pending && !error && (
          <p className="chat-panel__stopped" role="status">
            <Square size={13} aria-hidden="true" />
            {t('chat.stopped')}
          </p>
        )}
        {!pending && simLink && simLink.id !== activeTopic && (
          <div className="chat-panel__sim-link">
            <button
              type="button"
              className="btn"
              onClick={() => {
                void openTopic(simLink.id);
              }}
            >
              <FlaskConical size={14} aria-hidden="true" />
              {t('chat.openSimulation', { title: simLink.title })}
            </button>
          </div>
        )}
        <div ref={messagesEnd} />
      </div>

      <ChatComposer
        showQuickActions={teacherPage && hasAnswer}
        onQuickAction={quickAction}
        boardAsk={boardAsk}
        boardInWords={boardInWords}
        draft={draft}
        onDraftChange={setDraft}
        onFocusChange={setInBox}
        inputRef={input}
        onSend={submitDraft}
        busy={busy}
        pending={pending}
        engine={engine}
      />
      <footer className="chat-panel__footer">{t('chat.footer')}</footer>
    </section>
  );
}

/**
 * The AI label of an answer after "Viết tiếp": when another model wrote the rest (the quota
 * fallback, or a provider changed in Settings), both are named, and a fallback part keeps the
 * "dự phòng" mark.
 */
function continuationLabel(
  message: ChatMessageRecord,
  next: Pick<ReplyMetadata, 'model' | 'fallback'>,
): Pick<ChatMessageRecord, 'model' | 'fallback'> {
  const models = message.model ? message.model.split(' + ') : [];
  const model = models.includes(next.model) ? message.model : [...models, next.model].join(' + ');
  return {
    ...(model ? { model } : {}),
    ...(message.fallback === true || next.fallback === true ? { fallback: true } : {}),
  };
}
