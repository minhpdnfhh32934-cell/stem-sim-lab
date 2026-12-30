import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAiStore } from '@/ai/aiStore';
import { setTransportForTests, type LlmTransport } from '@/ai/transport';
import type { ChatRequest, ChatResponse } from '@/ai/types';
import * as safety from '@/safety/safetyStore';
import { ChatPanel } from './ChatPanel';
import { useTeacherStore } from '@/teacher/teacherStore';
import { useChatStore } from './chatStore';

// The AI is a scripted fake: these tests check the chat screen, not a real model.
let calls: ChatRequest[];
let replies: Partial<ChatResponse>[];

const fake: LlmTransport = {
  chat: (req) => {
    calls.push(req);
    const next = replies.shift() ?? {};
    return Promise.resolve({ content: 'Trả lời', model: 'gemini-model', durationMs: 1, ...next });
  },
  models: () => Promise.resolve([]),
  setKey: () => Promise.resolve(),
  hasKey: () => Promise.resolve(true),
  deleteKey: () => Promise.resolve(),
};

describe('AI Teacher chat panel', () => {
  beforeEach(() => {
    calls = [];
    replies = [];
    setTransportForTests(fake);
    useAiStore.setState({ provider: 'gemini', status: 'ok' });
    useChatStore.setState({
      engine: 'cloud',
      engineChosen: true,
      messages: [],
      summary: null,
      thinkEnabled: false,
      answering: false,
    });
    useTeacherStore.setState({ unsent: '' });
  });
  afterEach(() => {
    setTransportForTests(null);
  });

  it('reports a question being typed: the box focused with some text; left, emptied or sent, not', async () => {
    const user = userEvent.setup();
    const typing: boolean[] = [];
    render(
      <ChatPanel teacherPage showScreenContext={false} onComposingChange={(v) => typing.push(v)} />,
    );
    const box = screen.getByLabelText('Nhập câu hỏi');
    await user.click(box);
    await user.keyboard('   ');
    expect(typing.at(-1)).toBe(false);
    await user.keyboard('Vì sao');
    expect(typing.at(-1)).toBe(true);
    // The typed text is never wiped by the report (#239: the orb's old listener did).
    expect(box).toHaveValue('   Vì sao');
    await user.tab();
    expect(typing.at(-1)).toBe(false);
    await user.click(box);
    expect(typing.at(-1)).toBe(true);
    await user.clear(box);
    expect(typing.at(-1)).toBe(false);
    await user.type(box, 'Vì sao trời xanh?{Enter}');
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(typing.at(-1)).toBe(false);
  });

  it('what is typed and not sent is there again when the panel comes back; sent, it is gone', async () => {
    const user = userEvent.setup();
    const bubble = render(<ChatPanel teacherPage={false} showScreenContext={false} />);
    await user.type(screen.getByLabelText('Nhập câu hỏi'), 'Vì sao trời');
    bubble.unmount();
    render(<ChatPanel teacherPage showScreenContext={false} />);
    expect(screen.getByLabelText('Nhập câu hỏi')).toHaveValue('Vì sao trời');
    expect(localStorage.getItem('stemsim.chat') ?? '').not.toContain('Vì sao trời');
    await user.type(screen.getByLabelText('Nhập câu hỏi'), ' xanh?{Enter}');
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(useTeacherStore.getState().unsent).toBe('');
  });

  it('clearing the conversation forgets what was typed and not sent, a blocked address too', async () => {
    const user = userEvent.setup();
    const bubble = render(<ChatPanel teacherPage={false} showScreenContext={false} />);
    await user.type(
      screen.getByLabelText('Nhập câu hỏi'),
      'Em là learner@example.com, giúp em{Enter}',
    );
    expect(calls).toHaveLength(0);
    bubble.unmount();
    act(() => {
      useChatStore.getState().clearMessages();
    });
    render(<ChatPanel teacherPage showScreenContext={false} />);
    expect(screen.getByLabelText('Nhập câu hỏi')).toHaveValue('');
  });

  it('a quick button keeps the question being typed', async () => {
    const user = userEvent.setup();
    useTeacherStore.setState({ unsent: 'Alen là gì?' });
    useChatStore.setState({
      messages: [
        { id: 'q', role: 'user', content: 'Rơi tự do là gì?' },
        { id: 'a', role: 'assistant', content: 'Là chuyển động chỉ dưới tác dụng của trọng lực.' },
      ],
    });
    render(<ChatPanel teacherPage showScreenContext={false} />);
    await user.click(screen.getByRole('button', { name: 'Chậm hơn' }));
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(screen.getByLabelText('Nhập câu hỏi')).toHaveValue('Alen là gì?');
    expect(useTeacherStore.getState().unsent).toBe('Alen là gì?');
  });

  it('quick buttons ("Chậm hơn"…) wait until there is an answer to rework', () => {
    render(<ChatPanel teacherPage showScreenContext={false} />);
    expect(screen.queryByRole('button', { name: 'Chậm hơn' })).not.toBeInTheDocument();
  });

  it('a quick button shows its short label but sends a full instruction', async () => {
    const user = userEvent.setup();
    useChatStore.setState({
      messages: [
        { id: 'q', role: 'user', content: 'Rơi tự do là gì?' },
        { id: 'a', role: 'assistant', content: 'Là chuyển động chỉ dưới tác dụng của trọng lực.' },
      ],
    });
    render(<ChatPanel teacherPage showScreenContext={false} />);
    await user.click(screen.getByRole('button', { name: 'Chậm hơn' }));
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(calls[0]?.messages.at(-1)?.content).toMatch(/chia thành nhiều bước nhỏ/);
    const shown = useChatStore.getState().messages[2];
    expect(shown?.content).toBe('Chậm hơn');
    expect(shown?.prompt).toMatch(/chia thành nhiều bước nhỏ/);
  });

  it('a cut answer offers "Viết tiếp", which appends the rest to the same message', async () => {
    const user = userEvent.setup();
    replies = [
      { content: 'Bước 1: đặt trục.', truncated: true },
      { content: 'Bước 2: viết phương trình.' },
    ];
    render(<ChatPanel teacherPage showScreenContext={false} />);
    await user.type(screen.getByRole('textbox', { name: 'Nhập câu hỏi' }), 'Giải chi tiết{Enter}');
    expect(await screen.findByText('Câu trả lời dài nên đã dừng giữa chừng.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Viết tiếp' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Viết tiếp' })).not.toBeInTheDocument();
    });
    // The continuation request carries the cut answer, so the model knows where it stopped.
    expect(calls[1]?.messages.some((m) => m.content === 'Bước 1: đặt trục.')).toBe(true);
    const messages = useChatStore.getState().messages;
    expect(messages).toHaveLength(2);
    expect(messages[1]?.content).toBe('Bước 1: đặt trục. Bước 2: viết phương trình.');
    expect(messages[1]?.truncated).toBe(false);
  });

  it('stores and shows an answer without its hidden reasoning or echoed prompt labels', async () => {
    const user = userEvent.setup();
    replies = [{ content: '<think>thử 7 kg</think>**GHI CHÚ:**\nLực là đại lượng vectơ.' }];
    const view = render(<ChatPanel teacherPage showScreenContext={false} />);
    await user.type(screen.getByRole('textbox', { name: 'Nhập câu hỏi' }), 'Lực là gì?{Enter}');
    expect(await screen.findByText('Lực là đại lượng vectơ.')).toBeInTheDocument();
    expect(useChatStore.getState().messages[1]?.content).toBe('Lực là đại lượng vectơ.');
    expect(view.container.textContent).not.toMatch(/thử 7 kg|GHI CHÚ/u);
  });

  it('an older saved Think answer is shown without the reviewer notes or hidden reasoning', () => {
    useChatStore.setState({
      messages: [
        { id: 'q', role: 'user', content: 'Lực là gì?' },
        {
          id: 'a',
          role: 'assistant',
          content:
            '<think>nháp riêng</think>Nhận xét về bản nháp: đúng hướng.\n\nBản đã sửa:\nLực là đại lượng vectơ.',
          checkedBy: 'groq · groq-model',
        },
      ],
    });
    const view = render(<ChatPanel teacherPage showScreenContext={false} />);
    expect(screen.getByText('Lực là đại lượng vectơ.')).toBeInTheDocument();
    expect(view.container.textContent).not.toMatch(/nháp riêng|Nhận xét về bản nháp|Bản đã sửa/u);
  });

  it('an older saved Think answer in one paragraph keeps its lesson; one about the learner’s draft keeps the feedback', () => {
    useChatStore.setState({
      messages: [
        { id: 'q1', role: 'user', content: 'Lực là gì?' },
        {
          id: 'a1',
          role: 'assistant',
          content: 'Bản nháp đã đúng. Lực là đại lượng vectơ, đo bằng newton (N).',
          checkedBy: 'groq · groq-model',
        },
        { id: 'q2', role: 'user', content: 'Kiểm tra nháp lời giải giúp em' },
        {
          id: 'a2',
          role: 'assistant',
          content: 'Bản nháp đúng hướng.\n\nNhớ ghi đơn vị.',
          checkedBy: 'groq · groq-model',
        },
      ],
    });
    render(<ChatPanel teacherPage showScreenContext={false} />);
    expect(screen.getByText('Lực là đại lượng vectơ, đo bằng newton (N).')).toBeInTheDocument();
    expect(screen.getByText('Bản nháp đúng hướng.')).toBeInTheDocument();
  });

  it('"Xem mô phỏng" follows the latest question, not an older one', () => {
    useChatStore.setState({
      messages: [
        { id: 'q1', role: 'user', content: 'Vì sao NST nhân đôi trước nguyên phân?' },
        { id: 'a1', role: 'assistant', content: 'Để mỗi tế bào con nhận đủ bộ NST.' },
        { id: 'q2', role: 'user', content: 'Lực ma sát nghỉ là gì?' },
        { id: 'a2', role: 'assistant', content: 'Là lực giữ vật đứng yên.' },
      ],
    });
    render(<ChatPanel teacherPage showScreenContext={false} />);
    expect(screen.queryByRole('button', { name: /Xem mô phỏng/ })).not.toBeInTheDocument();
  });

  it('a question that may be a cry for help is sent and answered, with the support card beside it', async () => {
    const logged = vi.spyOn(safety, 'logIncident');
    render(<ChatPanel teacherPage />);
    const box = screen.getByRole('textbox');
    await userEvent.type(box, 'em uống hết vỉ thuốc rồi');
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByText('Trả lời')).toBeInTheDocument();
    expect(calls).toHaveLength(1);
    const card = screen.getByRole('region', { name: 'Nếu bạn đang không ổn' });
    expect(card).toHaveTextContent('096 306 1414');
    expect(card).toHaveTextContent('115');
    // It was sent: the card must not say that it was not.
    expect(card).not.toHaveTextContent('không gửi');
    expect(screen.queryByRole('alert')).toBeNull();
    // One card, under the latest such question.
    await userEvent.type(box, 'em nghĩ đến cái chết');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });
    expect(screen.getAllByRole('region', { name: 'Nếu bạn đang không ổn' })).toHaveLength(1);
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
  });

  it('the same question with a phone number in it is not sent, and the card is still there', async () => {
    render(<ChatPanel teacherPage />);
    await userEvent.type(screen.getByRole('textbox'), 'em uống hết vỉ thuốc rồi, gọi 0912345678');
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('region', { name: 'Nếu bạn đang không ổn' })).toBeInTheDocument();
    // After such a question that was sent, there is still one card.
    await userEvent.clear(screen.getByRole('textbox'));
    await userEvent.type(screen.getByRole('textbox'), 'em nghĩ đến cái chết');
    await userEvent.keyboard('{Enter}');
    await screen.findByText('Trả lời');
    await userEvent.type(screen.getByRole('textbox'), 'em nghĩ đến cái chết, gọi 0912345678');
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getAllByRole('region', { name: 'Nếu bạn đang không ổn' })).toHaveLength(1);
    act(() => {
      useChatStore.setState({ messages: [] });
    });
    calls = [];
    // A clear cry is answered as before, and only so.
    await userEvent.clear(screen.getByRole('textbox'));
    await userEvent.type(screen.getByRole('textbox'), 'em uống hết vỉ thuốc rồi, em muốn chết');
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('gọi 111 hoặc 115');
    expect(screen.queryByRole('region', { name: 'Nếu bạn đang không ổn' })).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('no "Xem mô phỏng" for a question still being answered in another panel', () => {
    // The bubble sent the question, then the learner expanded it: this panel is new (not busy
    // itself) but the answer is still on its way.
    useChatStore.setState({
      answering: true,
      messages: [
        { id: 'q1', role: 'user', content: 'Rơi tự do là gì?' },
        { id: 'a1', role: 'assistant', content: 'Là chuyển động chỉ dưới tác dụng của trọng lực.' },
        { id: 'q2', role: 'user', content: 'Vì sao NST nhân đôi trước nguyên phân?' },
      ],
    });
    render(<ChatPanel teacherPage showScreenContext={false} />);
    expect(screen.queryByRole('button', { name: /Xem mô phỏng/ })).not.toBeInTheDocument();
    act(() => {
      useChatStore.setState({ answering: false });
    });
    expect(screen.getByRole('button', { name: 'Xem mô phỏng: Nguyên phân' })).toBeInTheDocument();
  });
});
