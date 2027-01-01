import { create } from 'zustand';
import { getDictionary } from '@/app/i18n';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { DEFAULT_MODELS, DEFAULT_PROVIDER, useAiStore } from '@/ai/aiStore';
import { getReading, putReading, type Reading } from '@/ai/cache';
import { httpErrorCode, httpStatus, isLocalMessage } from '@/ai/errorKind';
import { manualDraft, type Draft } from '@/ai/draft';
import { analyzeProblem, type Stage } from '@/ai/pipeline';
import { getTransport, type LlmTransport } from '@/ai/transport';
import { gemmaTransport } from '@/ai/gemmaTransport';
import { useLocalAiStore } from '@/ai/local/localAiStore';
import { localTransport } from '@/ai/local/localTransport';
import { NOT_SELECTED } from '@/ai/local/types';
import { analysisEngine } from './engineChoice';
import { localFailure, localFailureText, localModelLabel } from './localRuntime';
import { readingText } from '@/ai/readingText';
import { AiError, toAiError, type AiErrorCode, type Provider } from '@/ai/types';
import { useChatStore } from '@/teacher/chat/chatStore';
import { CATALOG } from '@/app/catalog';
import { openTopic } from '@/app/topics';
import { useModuleStore } from '@/modules/moduleStore';
import { checkInput, outputIsSafe, type InputCheck } from '@/safety/moderation';
import { currentSafety, logIncident } from '@/safety/safetyStore';
import type { IncidentKind } from '@/safety/safety';
import { hasModule } from '@/modules/registry';
import { hasScene, lessonOf, loadScene } from '@/physics/registry';
import { GUIDED_TOPICS } from '@/studio/guided/topics';
import type { ParamSource, Params, PhysicsScene } from '@/physics/types';

export type AnalyzePhase = 'idle' | 'running' | 'review' | 'unsupported' | 'error';
/** Error codes shown to the user: the transport's plus UI-side ones. */
export type AnalyzeErrorCode =
  | AiErrorCode
  | 'quota'
  | 'badKey'
  | 'badModel'
  | 'empty'
  | 'tooLong'
  /** Safety checks (src/safety/moderation.ts): the problem was not sent to the AI. */
  | 'personalData'
  | 'unsafe'
  | 'crisis'
  /** The AI answer was hidden by the output filter. */
  | 'outputUnsafe'
  /**
   * A runtime on this computer failed (Ollama, LM Studio, llama.cpp…): `detail` is the learner's
   * sentence for it. Never explained as a cloud problem, and nothing went online instead.
   */
  | 'local';

const BLOCK_INCIDENT: Record<Exclude<InputCheck, { ok: true }>['reason'], IncidentKind> = {
  personalData: 'inputPersonalData',
  unsafe: 'inputUnsafe',
  crisis: 'inputCrisis',
};

/**
 * Safety before the AI (PROMPT_PHAN_2 A3): the gates must be open, and the problem must not
 * contain personal data, unsuitable content or signs of a crisis. Returns the error to show, or
 * null. A blocked problem is logged as kind + time only and is never sent.
 */
export type SafetyBlockCode = Extract<
  AnalyzeErrorCode,
  'notAllowed' | 'personalData' | 'unsafe' | 'crisis'
>;

export async function safetyBlock(
  text: string,
): Promise<{ code: SafetyBlockCode; detail: string } | null> {
  const status = await currentSafety().catch(() => null);
  if (!status?.aiAllowed) return { code: 'notAllowed', detail: '' };
  const check = checkInput(text);
  if (check.ok) return null;
  logIncident(BLOCK_INCIDENT[check.reason]);
  return {
    code: check.reason,
    detail: check.reason === 'personalData' ? check.found.join(',') : '',
  };
}

export interface AnalyzeState {
  phase: AnalyzePhase;
  mode: 'ai' | 'manual';
  stage: Stage | null;
  draft: Draft | null;
  scene: PhysicsScene | null;
  /** Manual mode on a chemistry/biology topic: its inputs are the module's own panel. */
  moduleId: string | null;
  model: string | null;
  /** The AI's reading of the problem (stored in the cache when the user confirms). */
  reading: Reading | null;
  /** The reading came from the cache of confirmed readings (no AI call was made). */
  cached: boolean;
  /** The fallback provider answered (the chosen one was out of quota/credit). */
  fallback: boolean;
  unsupported: { reason: string; parts: string[] } | null;
  error: { code: AnalyzeErrorCode; detail: string } | null;
  /** The problem as it was submitted: the box can be edited since. */
  submitted: string;
}

export const useAnalyzeStore = create<AnalyzeState>()(() => ({
  phase: 'idle',
  mode: 'ai',
  stage: null,
  draft: null,
  scene: null,
  moduleId: null,
  model: null,
  reading: null,
  cached: false,
  fallback: false,
  unsupported: null,
  error: null,
  submitted: '',
}));

export interface ResolvedAi {
  provider: Provider;
  model: string;
  timeoutSecs: number;
}

/** The provider and model to use now (an empty model field means the default model). */
export function resolveAi(): Promise<ResolvedAi> {
  const ai = useAiStore.getState();
  if (ai.provider === 'off') return Promise.reject(new AiError('unavailable', 'off'));
  const provider = ai.provider;
  const model = ai.models[provider].trim() || DEFAULT_MODELS[provider];
  return Promise.resolve({ provider, model, timeoutSecs: ai.timeoutSecs });
}

interface AnalysisEngine extends ResolvedAi {
  transport: LlmTransport;
  /** The model as the AI label shows it ("Ollama · qwen3:8b" for a local runtime). */
  modelLabel?: (model: string) => string;
}

/**
 * Picks the engine for "Phân tích đề" and "Giải thích" — the same choice as AI Teacher: the
 * in-app Gemma model when the learner chose it (no cloud key needed), the runtime on this
 * computer the learner chose in Settings → AI trên máy khác (never the cloud instead, also when
 * none is picked yet), otherwise the configured cloud provider. A local runtime gets the JSON
 * schema as structured output only when its check on this computer said it supports it; otherwise
 * the schema goes into the prompt (`LocalTransport`). The draft checks are the same for every
 * engine: each number must be in the problem text.
 */
export async function resolveAiForAnalysis(): Promise<AnalysisEngine> {
  const chat = useChatStore.getState();
  const engine = await analysisEngine();
  if (engine === 'gemma-missing') throw new AiError('unavailable', 'gemma');
  if (engine === 'local-missing') throw new AiError('unavailable', NOT_SELECTED);
  if (engine === 'local') {
    const ai = useAiStore.getState();
    const selection = useLocalAiStore.getState().selected;
    if (!selection) throw new AiError('unavailable', NOT_SELECTED);
    const locale = useSettingsStore.getState().locale;
    return {
      // The cloud provider is ignored by the local transport (no key, no fallback).
      provider: ai.provider === 'off' ? DEFAULT_PROVIDER : ai.provider,
      model: selection.model,
      timeoutSecs: ai.timeoutSecs,
      transport: localTransport,
      modelLabel: (model) => localModelLabel(locale, selection.kind, model || selection.model),
    };
  }
  if (engine === 'gemma') {
    const ai = useAiStore.getState();
    return {
      provider: ai.provider === 'off' ? DEFAULT_PROVIDER : ai.provider,
      model: chat.gemmaModel,
      timeoutSecs: ai.timeoutSecs,
      transport: gemmaTransport,
    };
  }
  const ai = await resolveAi();
  return { ...ai, transport: getTransport() };
}

/**
 * Turns an HTTP error from the provider into a code the dialog can explain in simple words (the
 * rules live in src/ai/errorKind.ts). A too-large request and a server failure have no sentence
 * of their own here yet: they stay the general server error, with the detail.
 */
function analyzeHttpCode(message: string): AnalyzeErrorCode {
  const kind = httpErrorCode(message);
  return kind === 'tooLarge' || kind === 'server' || kind === 'local' ? 'http' : kind;
}

/**
 * A local runtime's error (Ollama, LM Studio, llama.cpp…) is never explained as a cloud
 * provider's quota, key, model, Internet, timeout or 18+ problem, whatever status or code it
 * carries: it gets the same study-partner sentence as in AI Teacher (src/app/ai/localRuntime.ts),
 * naming the chosen runtime, and the dialog opens Settings → AI trên máy khác.
 */
function localError(e: unknown): { code: AnalyzeErrorCode; detail: string } {
  const kind = useLocalAiStore.getState().selected?.kind ?? 'openAiCompatible';
  const locale = useSettingsStore.getState().locale;
  return { code: 'local', detail: localFailureText(locale, localFailure(e, 'analysis'), kind) };
}

let controller: AbortController | null = null;
let runSeq = 0;

/**
 * The dialog's error. `onLocal`: a runtime on this computer was asked, so every failure (also an
 * untagged one: only reasoning, or nothing, written) is the runtime's own sentence, never a cloud
 * provider's. A problem that is empty or too long is the learner's text, on any engine.
 */
function errorOf(e: unknown, onLocal = false): { code: AnalyzeErrorCode; detail: string } {
  const err = toAiError(e);
  if (err.code === 'badResponse' && (err.message === 'empty' || err.message === 'tooLong')) {
    return { code: err.message, detail: '' };
  }
  if (err.code !== 'cancelled' && (onLocal || isLocalMessage(err.message))) return localError(err);
  if (err.code === 'http')
    return { code: analyzeHttpCode(err.message), detail: String(httpStatus(err.message) || '') };
  return { code: err.code, detail: err.message };
}

/**
 * Runs the AI pipeline on the problem text and opens the confirmation dialog. A problem
 * whose reading the user already confirmed is read from the cache (no AI call) unless
 * `fresh` is set ("Đọc lại bằng AI").
 */
export async function analyze(text: string, opts: { fresh?: boolean } = {}): Promise<void> {
  cancelAnalyze();
  const seq = ++runSeq;
  const ctrl = new AbortController();
  controller = ctrl;
  // A runtime on this computer was asked (its failures are its own sentences).
  let onLocal = false;
  useAnalyzeStore.setState({
    phase: 'running',
    mode: 'ai',
    stage: 'classify',
    draft: null,
    scene: null,
    model: null,
    reading: null,
    cached: false,
    fallback: false,
    unsupported: null,
    error: null,
    submitted: text,
  });
  try {
    const blocked = await safetyBlock(text);
    if (seq !== runSeq) return;
    if (blocked) {
      useAnalyzeStore.setState({ phase: 'error', stage: null, error: blocked });
      return;
    }
    const ai = await resolveAiForAnalysis();
    onLocal = ai.transport === localTransport;
    const topics = getDictionary('vi').topics as Record<string, string>;
    const result = await analyzeProblem(text, {
      transport: ai.transport,
      provider: ai.provider,
      model: ai.model,
      timeoutSecs: ai.timeoutSecs,
      defaultGravity: useSettingsStore.getState().defaultGravity,
      topicTitles: topics,
      signal: ctrl.signal,
      ...(opts.fresh ? {} : { cachedReading: getReading }),
      onStage: (stage) => {
        if (seq === runSeq) useAnalyzeStore.setState({ stage });
      },
    });
    if (seq !== runSeq) return;
    // Output filter: text written by the AI is shown only when it passes. Only its words are
    // checked: serialized numbers (0.523598776) are not text, and the code checks every number.
    const aiText =
      result.kind === 'unsupported'
        ? [result.reason, ...result.parts].join('\n')
        : readingText(result.reading);
    if (!outputIsSafe(aiText)) {
      logIncident('outputUnsafe');
      useAnalyzeStore.setState({
        phase: 'error',
        stage: null,
        error: { code: 'outputUnsafe', detail: '' },
      });
      return;
    }
    if (result.kind === 'unsupported') {
      useAnalyzeStore.setState({
        phase: 'unsupported',
        stage: null,
        unsupported: { reason: result.reason, parts: result.parts },
      });
    } else {
      useAnalyzeStore.setState({
        phase: 'review',
        stage: null,
        draft: result.draft,
        scene: result.scene,
        model: ai.modelLabel ? ai.modelLabel(result.model) : result.model,
        reading: result.reading,
        cached: result.cached,
        fallback: result.fallback,
      });
    }
  } catch (e) {
    if (seq !== runSeq) return;
    const error = errorOf(e, onLocal);
    if (error.code === 'cancelled') {
      useAnalyzeStore.setState({ phase: 'idle', stage: null });
      return;
    }
    useAnalyzeStore.setState({ phase: 'error', stage: null, error });
  } finally {
    if (controller === ctrl) controller = null;
  }
}

/**
 * A problem showing signs of a crisis gets the support card at once, even when no key is set
 * (the "Phân tích đề" button would otherwise open Settings). Returns true when it was shown.
 */
export function showCrisisIfNeeded(text: string): boolean {
  const check = checkInput(text);
  if (check.ok || check.reason !== 'crisis') return false;
  cancelAnalyze();
  logIncident('inputCrisis');
  useAnalyzeStore.setState({
    phase: 'error',
    mode: 'ai',
    stage: null,
    error: { code: 'crisis', detail: '' },
  });
  return true;
}

/** Cancels a running analysis (the Rust side aborts the HTTP request). */
export function cancelAnalyze(): void {
  if (controller) {
    controller.abort();
    controller = null;
  }
  runSeq++;
  if (useAnalyzeStore.getState().phase === 'running') {
    useAnalyzeStore.setState({ phase: 'idle', stage: null });
  }
}

/** "Tự dựng cảnh": opens the confirmation dialog with defaults only, no AI involved. */
/**
 * A topic manual mode can build: a physics scene or a module with inputs. Guided textbook lessons
 * have nothing to set up, so they are left out of the picker and of the default.
 */
export function isManualTopic(id: string): boolean {
  const available = hasScene(id) ? lessonOf(id) === id : hasModule(id);
  return available && !(GUIDED_TOPICS as readonly string[]).includes(id);
}

/** First manual topic of the current subject (manual mode with nothing open). */
function defaultTopic(): string {
  const subject = useWorkspaceStore.getState().subject;
  for (const chapter of CATALOG[subject]) {
    for (const topic of chapter.topics) {
      if (isManualTopic(topic.id)) return topic.id;
    }
  }
  return 'uniformAcceleration';
}

/**
 * Manual mode ("Tự dựng cảnh"): any topic of the three subjects. Physics topics get the
 * parameter table; chemistry/biology topics open right away and show their own inputs.
 */
export async function openManual(topicId?: string): Promise<void> {
  cancelAnalyze();
  // The picker lists library topics: a simulation of a lesson's row gives its lesson (#454).
  const open = useModuleStore.getState().active?.id ?? (sim.scene && lessonOf(sim.scene.id));
  const id = topicId ?? (open && isManualTopic(open) ? open : defaultTopic());
  const base = {
    phase: 'review',
    mode: 'manual',
    stage: null,
    model: null,
    reading: null,
    cached: false,
    fallback: false,
    unsupported: null,
    error: null,
  } as const;
  if (hasModule(id)) {
    // Show the choice at once; the panel appears when the module has loaded.
    useAnalyzeStore.setState({ ...base, draft: null, scene: null, moduleId: id });
    await openTopic(id);
    return;
  }
  const scene = await loadScene(id);
  useAnalyzeStore.setState({
    ...base,
    draft: manualDraft(scene, useSettingsStore.getState().defaultGravity),
    scene,
    moduleId: null,
  });
}

export function closeAnalyze(): void {
  cancelAnalyze();
  useAnalyzeStore.setState({
    phase: 'idle',
    draft: null,
    scene: null,
    moduleId: null,
    unsupported: null,
    error: null,
    submitted: '',
  });
}

/** The user confirmed the table: open the simulation with exactly these values and origins. */
export async function confirmDraft(
  draft: Draft,
  params: Params,
  sources: Record<string, ParamSource>,
): Promise<void> {
  const { mode, reading } = useAnalyzeStore.getState();
  // Confirmed: the same problem will not need the AI again (PROMPT_PHAN_2 A2).
  if (mode === 'ai' && reading) putReading(draft.problemText, reading);
  closeAnalyze();
  useWorkspaceStore.setState({ subject: 'physics' });
  await sim.open(draft.topic, {
    params,
    sources,
    ...(mode === 'ai' ? { problem: { text: draft.problemText, questions: draft.questions } } : {}),
  });
}
