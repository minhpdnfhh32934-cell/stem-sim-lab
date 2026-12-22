import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { setBuiltinClientForTests, type BuiltinClient } from './builtin/client';
import { useGemmaPrefs } from './gemmaPrefs';
import { allowGemmaAgain, gemmaBlockedByGpuFault } from './gpuSafety';
import { answeringHere } from './onDevice';

/**
 * "Dừng" must not skip the GPU-fault handling or the idle unload of `webGemmaChat` (review 2,
 * 2026-10-14). No model and no GPU: the worker, WebGPU and the "download finished" flags are fakes,
 * and the worker answers only when a test tells it to.
 */
vi.mock('./modelStore', () => ({
  deleteRepo: () => Promise.resolve(),
  opfsAvailable: () => false,
  repoStored: () => Promise.resolve(true),
}));

type Sent = Record<string, unknown> & { kind: string };
const sent: Sent[] = [];
let terminated = 0;
/** Every worker started; replies to 'load' and 'chat' wait until a test sends them. */
const workers: FakeWorker[] = [];
const current = () => workers.at(-1);

class FakeWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  constructor() {
    workers.push(this);
  }
  postMessage(msg: Sent) {
    sent.push(msg);
    if (msg.kind === 'init') this.answer({ kind: 'inited' });
  }
  answer(data: unknown) {
    setTimeout(() => {
      this.onmessage?.({ data });
    }, 0);
  }
  terminate() {
    terminated += 1;
  }
}

/** Every model counts as downloaded: `get` always finds its flag. */
function fakeIndexedDb() {
  const request = <T>(result: T) => {
    const r: { result: T; onsuccess: (() => void) | null } = { result, onsuccess: null };
    setTimeout(() => r.onsuccess?.(), 0);
    return r;
  };
  const db = {
    transaction: () => {
      const tx: { oncomplete: (() => void) | null; objectStore: () => unknown } = {
        oncomplete: null,
        objectStore: () => ({
          get: (id: string) => request({ id }),
          put: () => setTimeout(() => tx.oncomplete?.(), 0),
        }),
      };
      return tx;
    },
    close: () => undefined,
  };
  return { open: () => request(db) };
}

vi.stubGlobal('Worker', FakeWorker);
vi.stubGlobal('indexedDB', fakeIndexedDb());
Object.defineProperty(navigator, 'gpu', { value: {}, configurable: true });
// The browser takes its time to say how much space is free.
Object.defineProperty(navigator, 'storage', {
  value: { estimate: () => new Promise((r) => setTimeout(r, 10, { quota: 1e12, usage: 0 })) },
  configurable: true,
});
afterAll(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'gpu');
  Reflect.deleteProperty(navigator, 'storage');
});
afterEach(() => {
  allowGemmaAgain();
  useGemmaPrefs.setState({ unloadAfterMin: 0 });
  vi.restoreAllMocks();
});

const { downloadWebGemma, freeGemmaMemory, webGemmaChat } = await import('./webGemma');

const lastSent = (kind: string) => sent.filter((m) => m.kind === kind).at(-1);

const ask = (signal: AbortSignal) =>
  webGemmaChat({
    model: 'gemma3-1b',
    system: 'Trả lời ngắn.',
    messages: [{ role: 'user', content: 'Rơi tự do là gì?' }],
    signal,
  });

describe('webGemmaChat after "Dừng"', () => {
  it('a model loading when the learner stops still leaves the GPU memory after the idle time', async () => {
    useGemmaPrefs.setState({ unloadAfterMin: 5 });
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const controller = new AbortController();
    const answer = ask(controller.signal);
    await vi.waitFor(() => {
      expect(lastSent('load')).toBeDefined();
    });
    controller.abort();
    await expect(answer).rejects.toThrow('cancelled');
    current()?.answer({ kind: 'loaded', modelId: 'gemma3-1b', gpu: null });
    await vi.waitFor(() => {
      expect(timers.mock.calls.some(([, ms]) => ms === 5 * 60_000)).toBe(true);
    });
    // Nothing was asked of the model once it was stopped.
    expect(sent.filter((m) => m.kind === 'chat')).toHaveLength(0);
  });

  it('a GPU error that arrives after "Dừng" still turns Gemma off and replaces the worker', async () => {
    const controller = new AbortController();
    const answer = ask(controller.signal);
    await vi.waitFor(() => {
      expect(lastSent('chat')).toBeDefined();
    });
    const chatId = lastSent('chat')?.id;
    const before = terminated;
    controller.abort();
    await expect(answer).rejects.toThrow('cancelled');
    expect(lastSent('stop')).toMatchObject({ id: chatId });
    // The driver reset while the generation was being interrupted.
    current()?.answer({ kind: 'error', id: chatId, message: 'DXGI_ERROR_DEVICE_HUNG' });
    await vi.waitFor(() => {
      expect(gemmaBlockedByGpuFault()).toBe(true);
    });
    expect(terminated).toBe(before + 1);
  });

  it('an idle time chosen while the model waits counts from then', async () => {
    useGemmaPrefs.setState({ unloadAfterMin: 5 });
    sent.length = 0;
    const answer = ask(new AbortController().signal);
    await vi.waitFor(() => {
      expect(lastSent('load')).toBeDefined();
    });
    current()?.answer({ kind: 'loaded', modelId: 'gemma3-1b', gpu: null });
    await vi.waitFor(() => {
      expect(lastSent('chat')).toBeDefined();
    });
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const waits = (min: number) => timers.mock.calls.filter(([, ms]) => ms === min * 60_000).length;
    // Still answering: the wait starts at the end of the answer.
    useGemmaPrefs.setState({ unloadAfterMin: 15 });
    expect(waits(15)).toBe(0);
    current()?.answer({
      kind: 'reply',
      id: lastSent('chat')?.id,
      text: 'Vật rơi.',
      truncated: false,
    });
    await answer;
    expect(waits(15)).toBe(1);
    useGemmaPrefs.setState({ unloadAfterMin: 5 });
    expect(waits(5)).toBe(1);
  });

  it('a download waits for the load of a stopped question, before one asked later', async () => {
    freeGemmaMemory();
    sent.length = 0;
    const controller = new AbortController();
    const answer = ask(controller.signal);
    await vi.waitFor(() => {
      expect(lastSent('load')).toMatchObject({ modelId: 'gemma3-1b' });
    });
    controller.abort();
    await expect(answer).rejects.toThrow('cancelled');
    const download = downloadWebGemma('gemma3-270m', () => undefined);
    const later = new AbortController();
    const next = ask(later.signal);
    await new Promise((r) => setTimeout(r, 20));
    expect(sent.filter((m) => m.kind === 'load')).toHaveLength(1);
    current()?.answer({ kind: 'loaded', modelId: 'gemma3-1b', gpu: null });
    await vi.waitFor(() => {
      expect(lastSent('load')).toMatchObject({ modelId: 'gemma3-270m' });
    });
    expect(sent.filter((m) => m.kind === 'chat')).toHaveLength(0);
    later.abort();
    await expect(next).rejects.toThrow('cancelled');
    current()?.answer({ kind: 'loaded', modelId: 'gemma3-270m', gpu: null });
    await expect(download).resolves.toBeUndefined();
    await vi.waitFor(() => {
      expect(answeringHere()).toBe(false);
    });
  });

  it('a download cancelled while Qwen leaves the card never starts', async () => {
    freeGemmaMemory();
    sent.length = 0;
    let left = () => {};
    const stop = vi.fn(() => new Promise<void>((done) => (left = done)));
    setBuiltinClientForTests({ stop } as unknown as BuiltinClient);
    try {
      const controller = new AbortController();
      const download = downloadWebGemma('gemma3-270m', () => undefined, {
        signal: controller.signal,
      });
      const refused = expect(download).rejects.toThrow('cancelled');
      await vi.waitFor(() => {
        expect(stop).toHaveBeenCalled();
      });
      controller.abort();
      left();
      await refused;
      expect(lastSent('load')).toBeUndefined();
    } finally {
      setBuiltinClientForTests(null);
    }
  });
});
