import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MessageBody } from './MessageBody';
import { displayDelimiters, parseMessage } from './messageParse';

describe('parseMessage', () => {
  it('splits fences, display math and markdown', () => {
    const blocks = parseMessage('Hi\n```python\nprint(1)\n```\n$$x^2$$\nBye');
    expect(blocks.map((b) => b.kind)).toEqual(['md', 'code', 'math', 'md']);
  });

  it('keeps unclosed fences and dollars as plain text', () => {
    const blocks = parseMessage('```oops\nand $5 plus $6');
    expect(blocks).toEqual([{ kind: 'md', lines: ['```oops', 'and $5 plus $6'] }]);
  });
});

describe('MessageBody', () => {
  it('renders headings, bold, lists and rules instead of raw marks', () => {
    render(<MessageBody content={'### Tiêu đề\n**Đậm** nhé\n- một\n- hai\n---\nXong'} />);
    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('Tiêu đề');
    expect(screen.getByText('Đậm').tagName).toBe('STRONG');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(document.querySelector('.msg-hr')).not.toBeNull();
    expect(document.body.textContent).not.toContain('###');
  });

  it('keeps the step numbers of a numbered list, also after a formula between the steps', () => {
    render(
      <MessageBody
        content={'1. Chọn chiều dương.\n2. Viết công thức:\n$$s = v t$$\n3. Thay số.\n- ghi chú'}
      />,
    );
    const lists = document.querySelectorAll('.msg-list');
    expect([...lists].map((l) => l.tagName)).toEqual(['OL', 'OL', 'UL']);
    // The step after the formula is still step 3, not a new step 1.
    expect(lists[1]?.getAttribute('start')).toBe('3');
    expect(lists[0]?.getAttribute('start')).toBeNull();
  });

  it('bold around a formula is bold, with the formula drawn inside (no ** left)', async () => {
    // Gemma E2B writes this often (machine B's sweep 19/11, V2).
    render(<MessageBody content={'- **$\\Sigma F$ (Tổng hợp lực):** tổng các lực.'} />);
    const strong = document.querySelector('strong');
    expect(strong).toHaveTextContent('(Tổng hợp lực):');
    await waitFor(
      () => {
        expect(strong?.querySelector('.katex')).not.toBeNull();
        // KaTeX loads on first use: slow while many test files run at once.
      },
      { timeout: 5000 },
    );
    expect(document.body.textContent).not.toContain('**');
  });

  it('frames code instead of showing fences', () => {
    render(<MessageBody content={'Ví dụ:\n```python\nprint(1)\n```'} />);
    expect(document.querySelector('.msg-code__lang')).toHaveTextContent('python');
    expect(document.querySelector('.msg-code__body')).toHaveTextContent('print(1)');
    expect(document.body.textContent).not.toContain('```');
  });

  it('renders KaTeX formulas instead of dollar signs', async () => {
    render(<MessageBody content={'Ta có $$P = m \\cdot g$$ và $v_0$ nhé'} />);
    await waitFor(() => {
      expect(document.querySelector('.msg-math .katex')).not.toBeNull();
    });
    expect(document.body.textContent).not.toContain('$$');
  });

  it('never injects markup from hostile answers', () => {
    render(<MessageBody content={'<script>alert(1)</script>\n[click](javascript:alert(2))'} />);
    expect(document.querySelector('script')).toBeNull();
    expect(document.body.textContent).toContain('click');
    expect(document.querySelector('.chat-message__body a')).toBeNull();
  });

  it('shows where an AI-written link leads but never makes it clickable (audit SEC-03)', () => {
    render(<MessageBody content={'Xem [bài viết này](https://evil.example/login?next=1) nhé'} />);
    expect(document.querySelector('a')).toBeNull();
    expect(screen.getByText('bài viết này')).toBeInTheDocument();
    expect(screen.getByText('(evil.example)')).toBeInTheDocument();
    expect(screen.getByTitle('https://evil.example/login?next=1')).toBeInTheDocument();
  });
});

describe('MessageBody: a heading written with its mark twice (E2B, #342)', () => {
  it('"# # Rơi Tự Do" is the heading "Rơi Tự Do", no "#" left', () => {
    render(<MessageBody content={'# # Rơi Tự Do: chuyển động theo trọng lực\n\nChào em.'} />);
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      /^Rơi Tự Do: chuyển động theo trọng lực$/,
    );
    expect(document.body.textContent).not.toContain('#');
  });
});

describe('MessageBody: multiplication signs and emphasis', () => {
  it.each([
    'W = 2*3*4 = 24 J',
    's = 1/2 * 9.8 * 2^2 = 19.6 m',
    'Q = I*I*R*t',
    'P = (2+3)*4*(5) W',
    'F = 2 * 3 * 4 N',
  ])('keeps every sign of %s', (line) => {
    render(<MessageBody content={line} />);
    expect(document.body.textContent).toBe(line);
    expect(document.querySelector('em')).toBeNull();
  });

  it('keeps them inside a bold result', () => {
    render(<MessageBody content="**W = 2*3*4 = 24 J**" />);
    expect(document.body.textContent).toBe('W = 2*3*4 = 24 J');
    expect(document.querySelectorAll('strong')).toHaveLength(1);
    expect(document.querySelector('em')).toBeNull();
  });

  it.each([
    ['từ *nghiêng* này', 'nghiêng', 'từ nghiêng này'],
    ['nuôi cấy (*in vitro*).', 'in vitro', 'nuôi cấy (in vitro).'],
    ['**Nếu *không* làm**', 'không', 'Nếu không làm'],
    ['***đậm nghiêng***', 'đậm nghiêng', 'đậm nghiêng'],
  ])('still draws the emphasis of %s', (line, em, shown) => {
    render(<MessageBody content={line} />);
    expect(document.querySelector('em')).toHaveTextContent(em);
    expect(document.body.textContent).toBe(shown);
  });
});

describe('MessageBody: code inside a list or after words', () => {
  it('a block indented under a numbered item keeps its code, without the list indentation', () => {
    render(
      <MessageBody
        content={'1. Bước\n   ```python\n   s = 5\n   if s:\n     t = 1\n   ```\n2. Xong'}
      />,
    );
    const pre = document.querySelectorAll('pre');
    expect(pre).toHaveLength(1);
    expect(pre[0]?.textContent).toBe('s = 5\nif s:\n  t = 1');
    expect(document.querySelector('p')).toBeNull();
    expect(document.querySelectorAll('ol')[1]?.getAttribute('start')).toBe('2');
  });

  it('a block that starts after words on the same line is shown', () => {
    render(<MessageBody content={'Ví dụ: ```\n s = 5\n``` nhé'} />);
    expect(document.querySelector('pre')?.textContent).toBe(' s = 5');
    const words = [...document.querySelectorAll('p')].map((p) => p.textContent);
    expect(words).toEqual(['Ví dụ:', 'nhé']);
  });
});

describe('MessageBody: what online models write (delimiters, tables, small headings)', () => {
  it('draws formulas between \\( \\) and \\[ \\]', async () => {
    render(<MessageBody content={'Ta có \\(F = ma\\)\n\\[ s = \\tfrac12 a t^2 \\]'} />);
    await waitFor(
      () => {
        expect(document.querySelector('.msg-paragraph .katex')).not.toBeNull();
        expect(document.querySelector('.msg-math .katex')).not.toBeNull();
      },
      { timeout: 5000 },
    );
    expect(document.body.textContent).not.toMatch(/\\[()[\]]/);
  });

  it('leaves code and the row breaks of a formula as typed', () => {
    render(<MessageBody content={'```tex\n\\(F = ma\\) \\[ x \\]\n```'} />);
    expect(document.querySelector('pre')?.textContent).toBe('\\(F = ma\\) \\[ x \\]');
    const aligned = '$$\\begin{aligned} a \\\\[4pt] b \\end{aligned}$$';
    expect(displayDelimiters(`${aligned} và \\[ x \\]`)).toBe(`${aligned} và $$ x $$`);
  });

  it('draws a table, also with a formula that holds a bar', async () => {
    render(<MessageBody content={'So sánh:\n| a | b |\n|---|:--:|\n| 1 | $|x|$ |\nXong'} />);
    const rows = document.querySelectorAll('table tr');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.querySelectorAll('th')).toHaveLength(2);
    expect(rows[1]?.querySelectorAll('td')).toHaveLength(2);
    await waitFor(
      () => {
        expect(rows[1]?.querySelector('.katex')).not.toBeNull();
      },
      { timeout: 5000 },
    );
    const words = [...document.querySelectorAll('p')].map((p) => p.textContent);
    expect(words).toEqual(['So sánh:', 'Xong']);
  });

  it('lines with bars but no separator row stay text', () => {
    render(<MessageBody content={'| a | b |\n| 1 | 2 |'} />);
    expect(document.querySelector('table')).toBeNull();
    expect(document.body.textContent).toContain('| a | b |');
  });

  it('##### is a heading too', () => {
    render(<MessageBody content="##### Bước 1" />);
    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent(/^Bước 1$/);
  });
});
