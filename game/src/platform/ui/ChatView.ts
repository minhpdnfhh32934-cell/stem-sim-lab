import './chat.css';
import { Disposables } from '../../core/EventBus';
import type { Texts } from '../../core/i18n';
import type { GameSystem } from '../../core/SystemRunner';
import type { Game } from '../../game/Game';
import { CHAT_MAX } from '../../multiplayer/protocol';
import type { LanRooms } from '../net/LanRooms';
import { listen } from '../BrowserInput';
import { EMBEDDED, chatShown, checkLine, reportChat } from '../net/simlabHost';
import { el, keyLabel } from './dom';

/** A line stays on screen this long (s) after it came, then fades (all show while typing). */
const SHOW_S = 10;
/** The hotlines stay this long (s): time to read them and to write a number down. */
const CRISIS_S = 120;
/** Lines kept (older ones are dropped). */
const KEEP = 50;

/**
 * What a learner who writes of a crisis reads instead (PROMPT_PHAN_2 B1.4), nothing sent: the same
 * numbers as SimLab's own support card (docs/LEGAL_COMPLIANCE.md §4).
 */
export const crisisText = (t: Texts) =>
  t.ui(
    'chat.crisis',
    'Not sent to the room. It sounds like you are going through something very hard, and you are not alone. Please talk to an adult you trust now, or call 111 (child protection, free, 24/7) or Ngày Mai 096 306 1414 (13:00–20:30, Wednesday to Sunday). In danger right now: call 115.',
  );

interface Line {
  readonly root: HTMLElement;
  left: number;
}

/**
 * The room's chat (Phú 2026-11-12, as in Minecraft): in a LAN room, Enter opens a line at the
 * bottom left (the mouse freed, the game going on), Enter sends it, Esc closes it. Lines said in
 * the room show there for a while, then fade; all of them while typing. What players write is
 * shown as text, never markup, and never translated.
 */
export class ChatView implements GameSystem {
  readonly id = 'chat-view';
  private readonly root = el('div', 'chat hidden');
  private readonly list = el('ol', 'chat-lines');
  private readonly entry = el('input', 'chat-entry');
  private readonly lines: Line[] = [];
  private readonly subscriptions = new Disposables();
  private open = false;
  /** The room whose how-to line was shown (once per room, as the world first shows in it). */
  private told: string | null = null;

  constructor(
    private readonly parent: HTMLElement,
    private readonly game: Game,
    private readonly rooms: LanRooms,
    /** Another panel has the mouse: no chat opened over it. */
    private readonly panelHasMouse: () => boolean,
    private readonly capture: () => Promise<void>,
  ) {}

  /** The chat line is open and has the keys and the mouse (no pause for a freed mouse). */
  get shown(): boolean {
    return this.open;
  }

  init(): void {
    const { events, texts: t } = this.game;
    this.list.setAttribute('aria-live', 'polite');
    this.entry.type = 'text';
    this.entry.maxLength = CHAT_MAX;
    this.entry.autocomplete = 'off';
    this.entry.spellcheck = false;
    const label = () => {
      this.entry.placeholder = t.ui('chat.placeholder', 'Say something to the room…');
      this.entry.setAttribute('aria-label', t.ui('chat.label', 'Chat'));
    };
    label();
    this.entry.hidden = true;
    this.root.append(this.list, this.entry);
    this.parent.append(this.root);
    const s = this.subscriptions;
    s.add(events.subscribe('LanguageChanged', label));
    s.add(events.subscribe('ChatHeard', ({ name, text, own }) => this.add(name, text, own)));
    s.add(
      events.subscribe('RoomChanged', () => {
        if (this.game.peers.room) return;
        this.close(false);
        for (const line of this.lines.splice(0)) line.root.remove();
      }),
    );
    s.add(
      events.subscribe('SceneLoaded', ({ kind }) => {
        this.root.classList.toggle('hidden', kind === 'menu');
        if (kind === 'menu') this.close(false);
        else this.tell();
      }),
    );
    listen(s, document, 'keydown', (event) => this.key(event));
    // Typing: the line keeps every key (Esc too: no pause menu); Enter sends.
    this.entry.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        this.close(true);
      } else if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        const text = this.entry.value.trim();
        // Inside SimLab every line goes through its safety checks first (simlabHost.ts).
        const checked = text ? checkLine(text) : 'ok';
        if (checked === 'crisis') {
          this.line('chat-line system', crisisText(this.game.texts), CRISIS_S);
        } else if (checked !== 'ok') {
          this.line(
            'chat-line system',
            this.game.texts.ui(
              'chat.blocked',
              'Not sent: personal details (phone, address…) or unsuitable words stay off the room chat.',
            ),
          );
        } else if (text) this.rooms.chat(text);
        this.close(true);
      }
    });
    // A click on the scene takes the mouse back: the line closes, unsent.
    this.entry.addEventListener('blur', () => this.close(false));
  }

  update(dt: number): void {
    if (this.open) return;
    for (const line of this.lines) {
      if (line.left <= 0) continue;
      line.left -= dt;
      if (line.left <= 0) line.root.classList.add('faded');
    }
  }

  dispose(): void {
    this.subscriptions.dispose();
    this.root.remove();
  }

  private key(event: KeyboardEvent): void {
    if (this.open || event.repeat) return;
    if (!this.game.config.input.bindings.chat.includes(event.code)) return;
    const { phase, paused } = this.game.state.session;
    if (phase !== 'playing' || paused || !this.game.peers.room || this.panelHasMouse()) return;
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
    event.preventDefault();
    this.open = true;
    this.root.classList.add('open');
    this.entry.hidden = false;
    this.entry.value = '';
    if (document.pointerLockElement) document.exitPointerLock(); // the line needs the keys
    this.entry.focus();
    this.list.scrollTop = this.list.scrollHeight;
  }

  private close(capture: boolean): void {
    if (!this.open) return;
    this.open = false;
    this.root.classList.remove('open');
    this.entry.hidden = true;
    this.entry.blur();
    this.list.scrollTop = this.list.scrollHeight;
    if (capture) this.capture().catch(() => undefined); // refused: the HUD says to click
  }

  /**
   * In a room for the first time (as its world shows): how to chat and talk, a line in the chat
   * as Minecraft's own messages are (Phú 2026-11-13: the guide had to say it).
   */
  private tell(): void {
    const room = this.game.peers.room;
    if (!room || this.told === room.id) return;
    this.told = room.id;
    const { bindings } = this.game.config.input;
    const t = this.game.texts;
    this.line(
      'chat-line system',
      // Inside SimLab there is no voice (user decision 19/11/2026): chat only.
      EMBEDDED
        ? t.ui('chat.howToText', 'In this room: {chat} to chat.', {
            chat: keyLabel(bindings.chat[0], t),
          })
        : t.ui(
            'chat.howTo',
            'In this room: {chat} to chat, hold {talk} to talk (players near you hear you).',
            {
              chat: keyLabel(bindings.chat[0], t),
              talk: keyLabel(bindings.talk[0], t),
            },
          ),
    );
  }

  private line(cls: string, text: string, left = SHOW_S * 1.5): void {
    const root = el('li', cls, text);
    this.list.append(root);
    this.lines.push({ root, left });
    while (this.lines.length > KEEP) this.lines.shift()?.root.remove();
    this.list.scrollTop = this.list.scrollHeight;
  }

  private add(name: string, text: string, own: boolean): void {
    const t = this.game.texts;
    // Inside SimLab another player's line is shown only when it passes SimLab's checks.
    if (!own && !chatShown(text)) {
      this.line('chat-line system', t.ui('chat.hidden', 'A message was hidden.'));
      return;
    }
    const root = el('li', own ? 'chat-line own' : 'chat-line');
    root.append(el('span', 'chat-name', `<${name}>`), ' ', el('span', 'chat-text', text));
    if (EMBEDDED && !own) {
      // "Báo cáo": the line goes, SimLab's incident log keeps the kind and the time (no content).
      const report = el('button', 'chat-report', t.ui('chat.report', 'Report'));
      report.type = 'button';
      // A press must not take the focus from the line: its blur closes the chat before the click
      // (machine B's test, 19/11/2026).
      report.addEventListener('mousedown', (event) => event.preventDefault());
      report.addEventListener('click', () => {
        reportChat();
        root.replaceChildren(t.ui('chat.reported', 'Reported. The message was hidden.'));
        root.className = 'chat-line system';
      });
      root.append(' ', report);
    }
    this.list.append(root);
    this.lines.push({ root, left: SHOW_S });
    while (this.lines.length > KEEP) this.lines.shift()?.root.remove();
    this.list.scrollTop = this.list.scrollHeight;
  }
}
