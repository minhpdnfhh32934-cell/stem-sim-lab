import { act, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAiStore } from '@/ai/aiStore';
import { useLocalAiStore } from '@/ai/local/localAiStore';
import { setTransportForTests, type LlmTransport } from '@/ai/transport';
import { useVoiceStore } from '@/teacher/voice/voiceStore';
import { useChatStore } from '../chatStore';
import { TeacherSettings } from './TeacherSettings';

const fake: LlmTransport = {
  chat: () => Promise.reject(new Error('no call expected')),
  models: () => Promise.resolve([]),
  setKey: () => Promise.resolve(),
  hasKey: () => Promise.resolve(false),
  deleteKey: () => Promise.resolve(),
};

/** The two columns of "Dữ liệu của em đi đâu?". */
function flow() {
  const box = screen.getByRole('region', { name: 'Dữ liệu của em đi đâu?' });
  const [kept, sent] = within(box).getAllByRole('list');
  if (!kept || !sent) throw new Error('flow lists missing');
  return {
    kept: within(kept)
      .getAllByRole('listitem')
      .map((li) => li.textContent),
    sent: within(sent)
      .getAllByRole('listitem')
      .map((li) => li.textContent),
  };
}

const voice = (name: string, local: boolean) =>
  ({ name, lang: 'vi-VN', voiceURI: name, localService: local }) as SpeechSynthesisVoice;

describe('"Dữ liệu của em đi đâu?" with the AI on this computer', () => {
  beforeEach(() => {
    setTransportForTests(fake);
    useAiStore.setState({ provider: 'gemini' });
    useVoiceStore.setState({ enabled: false });
    useChatStore.setState({
      engine: 'local',
      engineChosen: true,
      thinkEnabled: false,
      webLookup: false,
      verifierProvider: 'claude',
    });
    useLocalAiStore.setState({
      selected: {
        kind: 'lmStudio',
        baseUrl: 'http://127.0.0.1:1234',
        model: 'qwen2.5-7b',
        label: 'LM Studio · qwen2.5-7b',
      },
    });
  });
  afterEach(() => {
    setTransportForTests(null);
    useLocalAiStore.setState({ selected: null });
  });

  it('lists nothing sent online while Think and Wikipedia are off, and names the program', () => {
    render(<TeacherSettings />);
    const { kept, sent } = flow();
    expect(sent).toEqual([
      'Không có gì được gửi lên mạng khi em hỏi AI Teacher (Deepthink và tra Wikipedia đang tắt).',
    ]);
    expect(kept).toContain(
      'Khi dùng AI trên máy khác (LM Studio, 127.0.0.1:1234): câu hỏi chỉ đi tới chương trình đó trên máy này.',
    );
    // No line about the API answering, photos or downloads.
    expect(sent.join(' ')).not.toMatch(/Gemini|HuggingFace|ảnh/);
  });

  it('with Think or Wikipedia on, says exactly what is sent and where', () => {
    useChatStore.setState({ thinkEnabled: true, webLookup: true });
    render(<TeacherSettings />);
    const { sent } = flow();
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatch(
      /^Deepthink đang bật: câu hỏi, bản nháp của AI trên máy, trích đoạn tài liệu liên quan \(kèm tên tệp\), tóm tắt phần trò chuyện cũ \(nếu có\) và ngữ cảnh màn hình \(nếu em bật\) → Claude để rà soát\. Không gửi tới nhà cung cấp dự phòng\.$/,
    );
    expect(sent[1]).toBe('Tra Wikipedia đang bật: câu hỏi → Wikipedia.');
  });

  it('reading aloud with a voice that reads online names it; one that reads here sends nothing', () => {
    const hoaiMy = voice('Microsoft HoaiMy Online (Natural) - Vietnamese (Vietnam)', false);
    const an = voice('Microsoft An - Vietnamese (Vietnam)', true);
    useVoiceStore.setState({ enabled: true, engine: 'system', voiceURI: '' });
    try {
      vi.stubGlobal('speechSynthesis', { getVoices: () => [hoaiMy] });
      const only = render(<TeacherSettings />);
      expect(flow().sent).toEqual([
        'Đọc to bằng giọng “Microsoft HoaiMy Online (Natural) - Vietnamese (Vietnam)” của máy, giọng này đọc qua mạng: chữ của câu trả lời → máy chủ của hãng làm giọng đó.',
      ]);
      only.unmount();
      // "Tự động" reads with "Microsoft An" once it is installed: nothing goes online.
      vi.stubGlobal('speechSynthesis', { getVoices: () => [hoaiMy, an] });
      const both = render(<TeacherSettings />);
      expect(flow().sent).toEqual([expect.stringMatching(/^Không có gì được gửi lên mạng/)]);
      both.unmount();
      // A Google voice that reads online is named too (not "Microsoft").
      vi.stubGlobal('speechSynthesis', {
        getVoices: () => [voice('Google Tiếng Việt', false)],
      });
      render(<TeacherSettings />);
      expect(flow().sent).toEqual([expect.stringContaining('“Google Tiếng Việt”')]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('the on-device voice that cannot read falls back to an online system voice: said', () => {
    const hoaiMy = voice('Microsoft HoaiMy Online (Natural) - Vietnamese (Vietnam)', false);
    useVoiceStore.setState({ enabled: true, engine: 'local', voiceURI: '' });
    try {
      vi.stubGlobal('speechSynthesis', { getVoices: () => [hoaiMy] });
      render(<TeacherSettings />);
      expect(flow().sent).toEqual([
        expect.stringMatching(/^Khi giọng đã chọn không đọc được, giọng “Microsoft HoaiMy/),
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('no Vietnamese voice: the default voice reads, and one that reads online is named', () => {
    const english = {
      name: 'Google US English',
      lang: 'en-US',
      voiceURI: 'Google US English',
      localService: false,
      default: true,
    } as SpeechSynthesisVoice;
    useVoiceStore.setState({ enabled: true, engine: 'system', voiceURI: '' });
    try {
      vi.stubGlobal('speechSynthesis', { getVoices: () => [english] });
      render(<TeacherSettings />);
      expect(flow().sent).toEqual([expect.stringContaining('“Google US English”')]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a voice list that arrives before the box listens is still read', () => {
    const hoaiMy = voice('Microsoft HoaiMy Online (Natural) - Vietnamese (Vietnam)', false);
    useVoiceStore.setState({ enabled: true, engine: 'system', voiceURI: '' });
    let reads = 0;
    try {
      // Empty at the first render, full afterwards, and no "voiceschanged" ever comes.
      vi.stubGlobal('speechSynthesis', {
        getVoices: () => (reads++ === 0 ? [] : [hoaiMy]),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      });
      render(<TeacherSettings />);
      expect(flow().sent).toEqual([expect.stringContaining('đọc qua mạng')]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a voice list that loads late updates what the box says', () => {
    const hoaiMy = voice('Microsoft HoaiMy Online (Natural) - Vietnamese (Vietnam)', false);
    useVoiceStore.setState({ enabled: true, engine: 'system', voiceURI: '' });
    let list: SpeechSynthesisVoice[] = [];
    const target = new EventTarget();
    try {
      vi.stubGlobal('speechSynthesis', {
        getVoices: () => list,
        addEventListener: target.addEventListener.bind(target),
        removeEventListener: target.removeEventListener.bind(target),
      });
      render(<TeacherSettings />);
      expect(flow().sent).toEqual([expect.stringMatching(/^Không có gì được gửi lên mạng/)]);
      list = [hoaiMy];
      act(() => {
        target.dispatchEvent(new Event('voiceschanged'));
      });
      expect(flow().sent).toEqual([expect.stringContaining('đọc qua mạng')]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('chosen but no program picked yet: still nothing online', () => {
    useLocalAiStore.setState({ selected: null });
    render(<TeacherSettings />);
    const { kept, sent } = flow();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/^Không có gì được gửi lên mạng/);
    expect(kept.some((k) => k.includes('(chưa chọn)'))).toBe(true);
  });
});

describe('"Dữ liệu của em đi đâu?" with an online provider', () => {
  beforeEach(() => {
    setTransportForTests(fake);
    useAiStore.setState({ provider: 'gemini', fallback: 'groq' });
    useVoiceStore.setState({ enabled: false });
    useLocalAiStore.setState({ selected: null });
    useChatStore.setState({
      engine: 'cloud',
      engineChosen: true,
      thinkEnabled: false,
      webLookup: false,
      verifierProvider: 'claude',
    });
  });
  afterEach(() => {
    setTransportForTests(null);
  });

  it('names the quota fallback and says what it would receive', () => {
    render(<TeacherSettings />);
    const { sent } = flow();
    expect(sent[0]).toBe(
      'Khi chọn “AI trực tuyến”: câu hỏi, các lượt trò chuyện gần đây, tóm tắt phần trò chuyện cũ (nếu có) và trích đoạn tài liệu liên quan (kèm tên tệp) → Gemini (khuyên dùng).',
    );
    expect(sent[1]).toBe(
      'Khi Gemini (khuyên dùng) hết lượt và Deepthink đang tắt: những gì gửi cho Gemini (khuyên dùng) → Groq (miễn phí) (dự phòng, chỉ khi đã có khóa).',
    );
  });

  it('no fallback line when the fallback is off or is the provider itself', () => {
    useAiStore.setState({ fallback: 'off' });
    const off = render(<TeacherSettings />);
    expect(flow().sent.join(' ')).not.toMatch(/hết lượt/);
    off.unmount();
    useAiStore.setState({ fallback: 'gemini' });
    render(<TeacherSettings />);
    expect(flow().sent.join(' ')).not.toMatch(/hết lượt/);
  });

  it('the Think line lists what the review really carries, and no fallback', () => {
    render(<TeacherSettings />);
    const think = flow().sent.find((s) => s.startsWith('Khi bật Deepthink'));
    expect(think).toBe(
      'Khi bật Deepthink: câu hỏi, bản nháp, trích đoạn tài liệu liên quan (kèm tên tệp), tóm tắt phần trò chuyện cũ (nếu có) và ngữ cảnh màn hình (nếu em bật) → Claude để rà soát. Không gửi tới nhà cung cấp dự phòng.',
    );
    // The summary of older turns is said to travel to the reviewer too.
    expect(flow().kept).toContain(
      'Bản tóm tắt phần trò chuyện cũ (do AI đang trả lời viết; gửi kèm câu hỏi tới AI đó, và tới bên rà soát khi bật Deepthink).',
    );
  });

  it('with Gemma answering, no fallback line (nothing goes to the answering API)', () => {
    useChatStore.setState({ engine: 'gemma', engineChosen: true });
    render(<TeacherSettings />);
    const { sent } = flow();
    expect(sent.join(' ')).not.toMatch(/hết lượt/);
    expect(sent[0]).toMatch(
      /^Khi dùng Gemma: chỉ khi bật Deepthink thì câu hỏi, bản nháp của Gemma, trích đoạn tài liệu liên quan \(kèm tên tệp\), tóm tắt phần trò chuyện cũ \(nếu có\) và ngữ cảnh màn hình \(nếu em bật\) mới được gửi → Claude để rà soát\. Không gửi tới nhà cung cấp dự phòng\.$/,
    );
  });
});
