/**
 * AI Teacher reads an answer aloud: the text is prepared apart from any voice (`speechPlan.ts`:
 * markup removed, pronunciation dictionary, Vietnamese words, chunks with planned pauses and
 * roles) and spoken by the chosen voice: a voice installed in Windows, Gemini's cloud voice, or
 * the on-device Vietnamese model (`naturalVoice.ts`: role prosody, same loudness, no clicks,
 * rendered one chunk ahead). When a cloud or on-device voice fails, the Windows voice takes over
 * and Settings says why.
 */
import { newRequestId, getTransport } from '@/ai/transport';
import { useAiStore } from '@/ai/aiStore';
import { isQuotaError } from '@/ai/fallback';
import { AiError } from '@/ai/types';
import { isAndroid } from '@/app/android/platform';
import { decodeAudio, isSilent, pause, playPcm, stopAudio, type Pcm } from './audio';
import { markWord } from './voiceLevel';
import { localVoiceStatus } from './localVoice';
import { speakNatural, type RenderCache } from './naturalVoice';
import { prepareSpeech, type PlannedChunk, type SpeechRole } from './speechPlan';
import { splitForSpeech, toSpeech, type SpeechChunk } from './vietnameseText';
import { GEMINI_STYLES, VOICE_PRESETS, useVoiceStore, type VoiceEngine } from './voiceStore';

/** Long answers are cut here so the teacher never reads forever. */
const MAX_SPEAK_CHARS = 2400;
/** Characters per Gemini request: a few sentences keep the intonation natural. */
const GEMINI_GROUP_CHARS = 420;

function synth(): SpeechSynthesis | null {
  try {
    return typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
  } catch {
    return null;
  }
}

export function speechSupported(): boolean {
  return synth() !== null;
}

export function listVoices(): SpeechSynthesisVoice[] {
  const s = synth();
  if (!s) return [];
  try {
    return s.getVoices();
  } catch {
    return [];
  }
}

/**
 * The voice list once it is known: Chromium/WebView2 return [] from getVoices() until the first
 * "voiceschanged". An empty list waits for that event (at most `timeoutMs`), then answers with
 * whatever is known, so a caller never decides on a list that has not loaded yet.
 */
export function voicesWhenLoaded(timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  const s = synth();
  const known = listVoices();
  if (!s || known.length > 0) return Promise.resolve(known);
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        s.removeEventListener('voiceschanged', finish);
      } catch {
        /* engine without events */
      }
      resolve(listVoices());
    };
    const timer = window.setTimeout(finish, timeoutMs);
    try {
      s.addEventListener('voiceschanged', finish);
    } catch {
      /* engine without events: the timeout decides */
    }
  });
}

/** Vietnamese voices installed in Windows or offered by the browser. */
export function vietnameseVoices(voices = listVoices()): SpeechSynthesisVoice[] {
  return voices.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('vi'));
}

/**
 * The voice to use: the one picked in Settings, else the best Vietnamese voice: one that reads on
 * this computer first (an online voice sends the text to Microsoft, which "Tự động" must not do
 * while one that reads here exists), natural ones before plain ones; else none (the engine then
 * reads with its default voice and `lang = vi-VN`).
 */
export function pickVoice(
  voices: SpeechSynthesisVoice[],
  wanted: string,
): SpeechSynthesisVoice | null {
  if (wanted) {
    const exact = voices.find((v) => v.voiceURI === wanted);
    if (exact) return exact;
  }
  const vi = vietnameseVoices(voices);
  const score = (v: SpeechSynthesisVoice) =>
    (voiceStaysOnDevice(v) ? 8 : 0) +
    (/natural|neural|online/i.test(v.name) ? 4 : 0) +
    (/hoaimy|namminh/i.test(v.name) ? 2 : 0) +
    (v.localService ? 1 : 0);
  return [...vi].sort((a, b) => score(b) - score(a))[0] ?? null;
}

/**
 * A voice that reads on this computer: installed (`localService`) and not an online voice by its
 * name (Edge and WebView2 list "… Online (Natural)" voices that read on Microsoft's servers).
 */
export function voiceStaysOnDevice(voice: SpeechSynthesisVoice): boolean {
  return voice.localService && !/online|natural/i.test(voice.name);
}

/**
 * The system voice that would read an answer, if it reads online (Edge's "… Online (Natural)", a
 * Google voice…): its maker gets the text. Null when it reads on this computer or there is none.
 */
export function onlineSystemVoice(
  voices: SpeechSynthesisVoice[],
  wanted: string,
): SpeechSynthesisVoice | null {
  const voice = systemVoice(voices, wanted);
  return voice && !voiceStaysOnDevice(voice) ? voice : null;
}

/**
 * The system voice that reads: the picked or best Vietnamese one, else the default voice. It is
 * always set on the utterance, so the engine never picks another one (which the data-flow box
 * could not name).
 */
export function systemVoice(
  voices: SpeechSynthesisVoice[],
  wanted: string,
): SpeechSynthesisVoice | null {
  return pickVoice(voices, wanted) ?? voices.find((v) => v.default) ?? voices[0] ?? null;
}

/**
 * The system voice for text that must stay on this computer: the voice picked in Settings when it
 * reads here (another one picked is never swapped in silently: nothing is read then), else the
 * best Vietnamese voice that reads here, else none.
 */
export function onDeviceSystemVoice(
  voices: SpeechSynthesisVoice[],
  wanted: string,
): SpeechSynthesisVoice | null {
  const picked = wanted ? voices.find((v) => v.voiceURI === wanted) : undefined;
  if (picked) return voiceStaysOnDevice(picked) ? picked : null;
  return pickVoice(voices.filter(voiceStaysOnDevice), '');
}

/**
 * Whether the chosen voice can read text that must stay on this computer (`onDevice`): the
 * on-device voice model when it is downloaded, or a system voice that reads here (also what reads
 * when the chosen on-device model is missing). Never the Gemini voice, which sends the text to
 * Google.
 */
export async function canSpeakOnDevice(): Promise<boolean> {
  const { engine, voiceURI } = useVoiceStore.getState();
  if (engine === 'local' && !isAndroid() && (await localVoiceStatus()) === 'ready') return true;
  if ((engine !== 'system' && engine !== 'local') || !speechSupported()) return false;
  return onDeviceSystemVoice(await voicesWhenLoaded(), voiceURI) !== null;
}

/** Kept for callers that only want the cleaned text (the chat's copy, tests). */
export function toSpokenText(content: string): string {
  return toSpeech(content).slice(0, MAX_SPEAK_CHARS);
}

let controller: AbortController | null = null;
/**
 * Counts the speeches: every stop (and so every new speech) moves it on, and a speech whose
 * number is no longer the current one never plays another sound (an old lesson's audio after a
 * new lesson started, or after the learner left).
 */
let generation = 0;

/**
 * One lesson's voice (the board keeps one per lesson; a chat answer gets its own). After the
 * chosen voice fails for a reason that will not pass within the lesson (a timeout, no network,
 * no quota, the daily cap, an on-device model that is missing, will not load, hangs or speaks
 * silence), the rest of it is read by the system voice at once instead of waiting for that voice
 * again at every sentence. Only that voice is skipped: another one chosen meanwhile is heard.
 */
export interface VoiceSession {
  /** The voice skipped for the rest of the session and why (null = the chosen voice is tried). */
  skipped: { engine: VoiceEngine; reason: string } | null;
  /**
   * Chunks the on-device voice already rendered in this lesson: a sentence read again after a
   * pause ("Tiếp tục") is heard at once.
   */
  rendered?: RenderCache;
}

export function newVoiceSession(): VoiceSession {
  return { skipped: null, rendered: new Map() };
}

export interface SpeakOptions {
  /** Pace on top of the learner's voice speed (the board's 0,75–2×). */
  rate?: number;
  /** Shared by the sentences of one lesson (see `VoiceSession`). */
  session?: VoiceSession;
  /** The sentence's role on the board (heading, step, result…); guessed from the words otherwise. */
  role?: SpeechRole;
  /** Key terms (the board's keywords and marked words): a short pause before each. */
  emphasis?: readonly string[];
  /**
   * The text must stay on this computer (the on-device reading of a circled picture): only the
   * on-device voice model or a system voice that reads here may say it, also when the chosen voice
   * fails; otherwise nothing is read (`canSpeakOnDevice` tells the caller beforehand).
   */
  onDevice?: boolean;
}

/** "code: message" for AI errors (Settings tells a timeout from a quota), else the message. */
function errorText(e: unknown): string {
  if (e instanceof AiError) return `${e.code}: ${e.message}`;
  return e instanceof Error ? e.message : String(e);
}

/** A failure that will not pass within a lesson: trying that voice again only adds waiting. */
function lastingFailure(e: unknown): boolean {
  if (e instanceof AiError) {
    // `internal`: the desktop bridge itself failed (toAiError); it will not pass either.
    return (
      isQuotaError(e) ||
      ['timeout', 'network', 'dailyLimit', 'missingKey', 'internal'].includes(e.code)
    );
  }
  // The graphics card failed (localVoice.ts VoiceCardFault): the next phrase loads on the CPU,
  // so the on-device voice is tried again rather than given up for the lesson.
  if (e instanceof Error && e.name === 'VoiceCardFault') return false;
  const message = e instanceof Error ? e.message : String(e);
  return (
    /^(?:gemini-tts-(?:no-key|unavailable)|voice-model-(?:missing|timeout|silent)|worker-crashed)$/.test(
      message,
    ) || message.startsWith('voice-model-load-')
  );
}

/** How far a voice got: phrases fully played (the fallback continues from there, VOI-01). */
interface Progress {
  played: number;
}

/** The style's pace and pitch; an unknown stored style falls back to the default (VOI-03). */
function stylePreset(style: string): { rate: number; pitch: number } {
  const presets: Partial<Record<string, { rate: number; pitch: number }>> = VOICE_PRESETS;
  return presets[style] ?? VOICE_PRESETS.vui;
}

/** Read through a function: the signal is aborted while a phrase plays. */
const stopped = (signal: AbortSignal) => signal.aborted;

/** Reads text aloud with the teacher's voice. Resolves when done, stopped or unavailable. */
export async function speak(text: string, opts: SpeakOptions = {}): Promise<void> {
  stopSpeaking();
  const mine = generation;
  const store = useVoiceStore.getState();
  const session = opts.session ?? newVoiceSession();
  // Skipped for this lesson: the system voice reads at once, and Settings keeps the reason.
  const engine = session.skipped?.engine === store.engine ? 'system' : store.engine;
  const onDevice = opts.onDevice === true;
  // Text that must stay here is never handed to a voice that reads online.
  if (onDevice && engine !== 'local') {
    const voices = listVoices();
    if (engine !== 'system') return;
    if (onDeviceSystemVoice(voices, store.voiceURI) === null) {
      // Nothing is read: Settings must not keep saying the Windows voice read the lesson.
      store.setLastError(noVoiceError(voices, true));
      return;
    }
  }
  const plan = prepareSpeech(text, {
    ...(opts.role ? { role: opts.role } : {}),
    ...(opts.emphasis ? { emphasis: opts.emphasis } : {}),
  });
  // The on-device voice says the plan's chunks; the others keep their sentence-sized phrases.
  const chunks: SpeechChunk[] = engine === 'local' ? plan.chunks : splitForSpeech(plan.text);
  if (chunks.length === 0) return;
  const ctrl = new AbortController();
  controller = ctrl;
  store.setSpeaking(true);
  const rate = Math.min(2, Math.max(0.5, opts.rate ?? 1));
  const progress: Progress = { played: 0 };
  const current = () => generation === mine && !ctrl.signal.aborted;
  try {
    if (engine === 'local') {
      await speakLocal(plan.chunks, ctrl.signal, rate, progress, current, session.rendered);
    } else {
      await speakWith(engine, chunks, ctrl.signal, rate, progress, onDevice);
    }
    if (current()) {
      const skippedReason =
        session.skipped?.engine === store.engine ? session.skipped.reason : null;
      useVoiceStore.getState().setLastError(skippedReason);
    }
  } catch (e) {
    if (!current()) return;
    const message = errorText(e);
    console.warn('[teacher-voice]', message);
    if (current()) useVoiceStore.getState().setLastError(message);
    if (engine !== 'system' && lastingFailure(e)) session.skipped = { engine, reason: message };
    // The learner still hears the answer: the operating-system voice takes over from the first
    // phrase not yet heard, so nothing is read twice (audit VOI-01). Text that must stay here is
    // taken over only by a system voice that reads here.
    if (engine !== 'system' && speechSupported()) {
      await speakSystem(
        chunks.slice(progress.played),
        ctrl.signal,
        rate,
        { played: 0 },
        onDevice,
      ).catch((fallback: unknown) => {
        const text = errorText(fallback);
        console.warn('[teacher-voice] fallback', text);
        // Nothing was read: Settings must not say the Windows voice took over.
        if (current()) useVoiceStore.getState().setLastError(text);
      });
    }
  } finally {
    if (controller === ctrl) {
      controller = null;
      useVoiceStore.getState().setSpeaking(false);
    }
  }
}

function speakWith(
  engine: Exclude<VoiceEngine, 'local'>,
  chunks: SpeechChunk[],
  signal: AbortSignal,
  rate: number,
  progress: Progress,
  onDevice: boolean,
) {
  // `speak` never gets here with text that must stay on this computer and the Gemini voice.
  if (engine === 'gemini') {
    if (onDevice) return Promise.resolve();
    return speakGemini(chunks, signal, rate, progress);
  }
  return speakSystem(chunks, signal, rate, progress, onDevice);
}

/**
 * Which speech is the latest: it changes when a new speech starts or speech stops. Read right
 * after `speak(...)` (its first step runs at once), it names that speech, so a caller can stop
 * its own speech later without cutting someone else's (`VoiceSettings`' preview).
 */
export function speechId(): number {
  return generation;
}

/** Stops any ongoing teacher speech. Safe to call anytime. */
export function stopSpeaking(): void {
  generation++;
  controller?.abort();
  controller = null;
  try {
    synth()?.cancel();
  } catch {
    /* no speech engine */
  }
  stopAudio();
  if (useVoiceStore.getState().speaking) useVoiceStore.getState().setSpeaking(false);
}

// ------------------------------------------------------------ operating-system voice

/** Why the system voice read nothing: none listed, or only voices that read online. */
function noVoiceError(voices: readonly SpeechSynthesisVoice[], onDevice: boolean): string {
  return onDevice && voices.length > 0 ? 'no-system-voice-here' : 'no-system-voice';
}

async function speakSystem(
  chunks: SpeechChunk[],
  signal: AbortSignal,
  rate: number,
  progress: Progress,
  /** Only a voice that reads on this computer (`SpeakOptions.onDevice`); none → nothing is read. */
  onDevice = false,
): Promise<void> {
  const s = synth();
  if (!s) throw new Error('no-speech-engine');
  const store = useVoiceStore.getState();
  const preset = stylePreset(store.style);
  // The list often loads late: without a voice the engine would choose one itself, which may read
  // online without the data-flow box naming it. Nothing is read then.
  const voices = await voicesWhenLoaded();
  const voice = onDevice
    ? onDeviceSystemVoice(voices, store.voiceURI)
    : systemVoice(voices, store.voiceURI);
  if (!voice) throw new Error(noVoiceError(voices, onDevice));
  for (const chunk of chunks) {
    if (signal.aborted) return;
    await new Promise<void>((resolve, reject) => {
      const utterance = new SpeechSynthesisUtterance(chunk.text);
      utterance.lang = voice.lang;
      utterance.voice = voice;
      utterance.rate = preset.rate * store.speed * rate;
      utterance.pitch = preset.pitch;
      // Some engines never fire "end": a phrase may not hold the teacher for ever.
      const guard = window.setTimeout(done, 8000 + chunk.text.length * 150);
      function settle() {
        window.clearTimeout(guard);
        signal.removeEventListener('abort', cancel);
      }
      function done() {
        settle();
        resolve();
      }
      function cancel() {
        s?.cancel();
        done();
      }
      utterance.onend = done;
      // The system voice's sound never passes through the page: each word pulses the orb
      // (an illustration, #234 step 3).
      utterance.onboundary = (event: SpeechSynthesisEvent) => {
        if (event.name !== 'sentence') markWord();
      };
      // A stop or a new phrase interrupts or cancels: not an error. Anything else (not allowed,
      // synthesis failed…) is reported and the phrase was not heard.
      utterance.onerror = (event: SpeechSynthesisErrorEvent) => {
        // Optional: some speech engines (and test doubles) call the handler without an event.
        const error = (event as Partial<SpeechSynthesisErrorEvent> | undefined)?.error ?? 'unknown';
        if (error === 'interrupted' || error === 'canceled' || signal.aborted) {
          done();
          return;
        }
        settle();
        reject(new Error(`system-voice-${error}`));
      };
      signal.addEventListener('abort', cancel, { once: true });
      s.speak(utterance);
    });
    if (!stopped(signal)) progress.played++;
    await pause(chunk.pauseMs, signal);
  }
}

// ------------------------------------------------------------ Gemini voice

/** Phrases joined into requests of a few sentences; the pauses become Gemini pause tags. */
export function geminiGroups(chunks: SpeechChunk[], max = GEMINI_GROUP_CHARS): string[] {
  return geminiGroupSizes(chunks, max).map((g) => g.text);
}

/** The groups and how many phrases each holds (so a failure knows what was already heard). */
export function geminiGroupSizes(
  chunks: SpeechChunk[],
  max = GEMINI_GROUP_CHARS,
): { text: string; phrases: number }[] {
  const groups: { text: string; phrases: number }[] = [];
  let current = '';
  let count = 0;
  for (const c of chunks) {
    const piece = c.pauseMs >= 450 ? `${c.text} <long pause>` : c.text;
    if (current && current.length + piece.length + 1 > max) {
      groups.push({ text: current, phrases: count });
      current = piece;
      count = 1;
    } else {
      current = current ? `${current} ${piece}` : piece;
      count++;
    }
  }
  if (current) groups.push({ text: current, phrases: count });
  return groups.map((g) => ({ ...g, text: g.text.replace(/\s*<long pause>$/, '') }));
}

function speedWords(speed: number): string {
  if (speed <= 0.9) return ' Nói chậm.';
  if (speed < 0.98) return ' Nói hơi chậm.';
  if (speed >= 1.2) return ' Nói nhanh.';
  if (speed > 1.05) return ' Nói hơi nhanh.';
  return '';
}

async function speakGemini(
  chunks: SpeechChunk[],
  signal: AbortSignal,
  rate: number,
  progress: Progress,
): Promise<void> {
  const transport = getTransport();
  if (!transport.tts) throw new Error('gemini-tts-unavailable');
  if (!(await transport.hasKey('gemini'))) throw new Error('gemini-tts-no-key');
  const store = useVoiceStore.getState();
  const styles: Partial<Record<string, string>> = GEMINI_STYLES;
  const style = `${styles[store.style] ?? GEMINI_STYLES.vui}${speedWords(store.speed * rate)}`;
  const timeoutSecs = Math.max(30, useAiStore.getState().timeoutSecs);
  const tts = transport.tts.bind(transport);
  const fetchGroup = async (text: string): Promise<Pcm> => {
    const audio = await tts(
      {
        requestId: newRequestId(),
        model: store.geminiModel,
        voice: store.geminiVoice,
        style,
        text,
        timeoutSecs,
      },
      signal,
    );
    const pcm = decodeAudio(audio.audio, audio.mimeType);
    // Empty or silent audio is not speech: the system voice then reads these phrases.
    if (isSilent(pcm)) throw new Error('gemini-tts-silent');
    return pcm;
  };
  // While one group plays, the next is already being made.
  const groups = geminiGroupSizes(chunks);
  let next = groups[0] ? fetchGroup(groups[0].text) : null;
  for (let i = 0; i < groups.length && next; i++) {
    const pcm = await next;
    const after = groups[i + 1];
    next = after ? fetchGroup(after.text) : null;
    next?.catch(() => undefined);
    if (signal.aborted) return;
    await playPcm(pcm, signal);
    if (!stopped(signal)) progress.played += groups[i]?.phrases ?? 0;
    await pause(220, signal);
  }
}

// ------------------------------------------------------------ on-device voice

/**
 * The plan's chunks, each with its pause, prosody and loudness (`naturalVoice.ts`). The
 * learner's speed is the playback rate (the same for every chunk, so the voice keeps one pitch);
 * a role's pace is set when the chunk is rendered.
 */
function speakLocal(
  chunks: PlannedChunk[],
  signal: AbortSignal,
  rate: number,
  progress: Progress,
  current: () => boolean,
  cache: RenderCache | undefined,
): Promise<void> {
  return speakNatural(chunks, signal, {
    speed: useVoiceStore.getState().speed * rate,
    current,
    ...(cache ? { cache } : {}),
    played: () => {
      progress.played++;
    },
  });
}
