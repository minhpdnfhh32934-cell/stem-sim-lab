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
    'W = F *s*cos(α) = 5 *2*3',
    '2*3*v₀ + 2*3*½',
    '2\\*cos(a) + 2*cos( b )',
    'a ** 2 + b ** 2',
    // A power glued to its operands: "23 + 42 = 24" with a bold middle until 0.13.1.
    '2**3 + 4**2 = 24',
    'x**2 + y**2 = r**2',
    '(a+b)**2 - 10**-3',
    'sin**2 x + cos**2 x = 1',
    // A superscript also opens a factor: a root, a fraction, a nuclide.
    'R = 1,2*10⁻¹⁵*³√27',
    'W = 100*4*¹/₂',
    'V = 2*3*³√8',
    'V = a*b*³√c',
    '2*¹H + 2*¹n → ⁴He',
    // A degree, a percentage and a minute are operands too.
    'A = 100*cos60°*5*√3 J',
    'A = 100*cos60°*5*(2) J',
    'P = 20%*5*√2 W',
  ])('keeps every sign of %s', (line) => {
    render(<MessageBody content={line} />);
    expect(document.body.textContent).toBe(line);
    expect(document.querySelector('em')).toBeNull();
  });

  it.each([
    ['**Đáp án: 10**3 m**', 'Đáp án: 10**3 m', ['Đáp án: 10**3 m']],
    ['Vậy **W = 2**3 + 4**2 = 24** nhé', 'Vậy W = 2**3 + 4**2 = 24 nhé', ['W = 2**3 + 4**2 = 24']],
    ['Vậy **W = 2**3 + 4**2** nhé', 'Vậy W = 2**3 + 4**2 nhé', ['W = 2**3 + 4**2']],
    ['**Đáp án: x**2**', 'Đáp án: x**2', ['Đáp án: x**2']],
    ['Vậy **S = x**2 + y**2**.', 'Vậy S = x**2 + y**2.', ['S = x**2 + y**2']],
    ['**S = (a+b)**2** nhé', 'S = (a+b)**2 nhé', ['S = (a+b)**2']],
    ['**Bước** x**2** và **y**', 'Bước x2 và y', ['Bước', '2', 'y']],
    ['**a**: 2**3 và **b**: 3**2', 'a: 2**3 và b: 3**2', ['a', 'b']],
    ['Ta có**2 + 3**-4 = 1', 'Ta có2 + 3-4 = 1', ['2 + 3']],
    ['Khoảng **5**-10 m', 'Khoảng 5-10 m', ['5']],
    ['**Bước** 2 và **3** vật', 'Bước 2 và 3 vật', ['Bước', '3']],
  ])('%s: a power and bold on one line', (line, text, strong) => {
    render(<MessageBody content={line} />);
    expect(document.body.textContent).toBe(text);
    expect([...document.querySelectorAll('strong')].map((b) => b.textContent)).toEqual(strong);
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
    // Before the index of a symbol a star is no multiplication sign.
    ['*v*₀ = 5 m/s', 'v', 'v₀ = 5 m/s'],
    ['E = ½*mv*²', 'mv', 'E = ½mv²'],
    ['*x*ᵢ và 3', 'x', 'xᵢ và 3'],
    ['a = *v*²/r', 'v', 'a = v²/r'],
    ['s = *gt*²/2', 'gt', 's = gt²/2'],
    ['½*mv₁*²', 'mv₁', '½mv₁²'],
    // A function or a unit in brackets after an italic symbol.
    ['*v*(t) = 5t', 'v', 'v(t) = 5t'],
    ['Quãng đường *s*(m)', 's', 'Quãng đường s(m)'],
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

/** What was drawn, read before KaTeX loads: a formula still shows its TeX. */
function drawn(content: string) {
  const { container } = render(<MessageBody content={content} />);
  const texts = (selector: string) =>
    [...container.querySelectorAll(selector)].map((e) => e.textContent);
  return {
    text: container.textContent,
    strong: texts('strong'),
    em: texts('em'),
    formulas: texts('.equation'),
    code: texts('code:not(.equation)'),
    display: container.querySelectorAll('.msg-math').length,
    paragraphs: container.querySelectorAll('p').length,
    cells: texts('td'),
  };
}

describe('MessageBody: bold, formulas and code on one line', () => {
  it.each([
    ['- **Lực** (\\(F\\)): đơn vị **N**', ['Lực', 'N'], ['F']],
    ['**Lực** $F$ và **khối lượng** $m$', ['Lực', 'khối lượng'], ['F', 'm']],
    ['**Lực** \\(F\\) và **khối lượng** \\(m\\)', ['Lực', 'khối lượng'], ['F', 'm']],
    ['**Có $O_2$:** tức là **2** nguyên tử', ['Có O_2:', '2'], ['O_2']],
    ['**Gọi `v_0` và \\(a\\)** nhé', ['Gọi v_0 và a'], ['a']],
  ])('%s: only the words between their own marks are bold', (line, strong, formulas) => {
    const shown = drawn(line);
    expect(shown.strong).toEqual(strong);
    expect(shown.formulas).toEqual(formulas);
    expect(shown.text).not.toContain('**');
  });

  it.each([
    ['**Bước 1: **Đổi đơn vị.', ['Bước 1: '], []],
    ['**Bước 2: **Thay số: **F = 10 N**.', ['Bước 2: ', 'F = 10 N'], []],
    ['** Đề bài ** cho m = 2 kg', [' Đề bài '], []],
    ['**a** và ***b*** và **c *d***', ['a', 'b', 'c d'], ['b', 'd']],
  ])('%s: a space inside the marks, or italics, keep them', (line, strong, em) => {
    const shown = drawn(line);
    expect(shown.strong).toEqual(strong);
    expect(shown.em).toEqual(em);
    expect(shown.text).not.toContain('*');
  });

  it.each([
    [
      'It costs $5. With \\(P\\) it is \\(E = Pt\\).',
      'It costs $5. With P it is E = Pt.',
      ['P', 'E = Pt'],
    ],
    [
      'At $0.12 per kWh, \\(E = 6\\) costs $0.72.',
      'At $0.12 per kWh, E = 6 costs $0.72.',
      ['E = 6'],
    ],
    ['\\(a\\)\\(b\\) và \\(c\\)\\(d\\)', 'ab và cd', ['a', 'b', 'c', 'd']],
    ['\\(\\$5\\) mỗi kWh, \\(E\\)', '\\$5 mỗi kWh, E', ['\\$5', 'E']],
  ])('%s: a dollar sign or the next formula takes no words', (line, text, formulas) => {
    const shown = drawn(line);
    expect(shown.text).toBe(text);
    expect(shown.formulas).toEqual(formulas);
    expect(shown.display).toBe(0);
  });

  it('a bar inside \\( \\) stays in its table cell', () => {
    const shown = drawn('| Đại lượng | CT |\n|---|---|\n| Lực | \\(|F| = ma\\) |');
    expect(shown.cells).toEqual(['Lực', '|F| = ma']);
    expect(shown.formulas).toEqual(['|F| = ma']);
  });

  it('an answer that shows how to type a formula keeps its delimiters', () => {
    const line =
      'Viết `\\( F = ma \\)`, `\\[ F = ma \\]`, `$F = ma$` hoặc `$$F = ma$$` trong LaTeX: $a$.';
    const shown = drawn(line);
    expect(shown.code).toEqual(['\\( F = ma \\)', '\\[ F = ma \\]', '$F = ma$', '$$F = ma$$']);
    expect(shown.formulas).toEqual(['a']);
    expect(shown.paragraphs).toBe(1);
    expect(shown.display).toBe(0);
    expect(shown.text).not.toContain('`');
  });

  it('code between ``` on one line is inline code, and opens no block', () => {
    const { container } = render(
      <MessageBody
        content={
          'Công thức ```F = ma``` là định luật II Newton, rất quan trọng.\nVí dụ:\n```python\nF = 10\n```\nHết'
        }
      />,
    );
    const words = [...container.querySelectorAll('p')].map((p) => p.textContent);
    expect(words).toEqual([
      'Công thức F = ma là định luật II Newton, rất quan trọng.',
      'Ví dụ:',
      'Hết',
    ]);
    expect(container.querySelector('p code')?.textContent).toBe('F = ma');
    expect(container.querySelector('.msg-code__lang')?.textContent).toBe('python');
    expect(container.querySelector('pre')?.textContent).toBe('F = 10');
  });

  it('words right after ``` are code: none is cut off as the name of a language', () => {
    // A saved answer of Gemma 3 1B: "* 74,5 g/mole" was shown nowhere.
    const { container } = render(
      <MessageBody content={'Là:\n\n```text{ZnCl2} ≈ 0,86 * 74,5 g/mole\n```\nDo đó'} />,
    );
    expect(container.querySelector('pre')?.textContent).toBe('text{ZnCl2} ≈ 0,86 * 74,5 g/mole');
    expect(container.querySelector('.msg-code__lang')).toBeNull();
  });

  it('a list of display formulas leaves no lone "-" above each', () => {
    const shown = drawn('Hai lực:\n- \\[F = ma\\]\n- \\[P = mg\\]');
    expect(shown.text).toBe('Hai lực:F = maP = mg');
    expect(shown.display).toBe(2);
  });

  it('a display formula in a table cell stays in the cell', () => {
    const shown = drawn(
      '| Đại lượng | Công thức |\n|---|---|\n| Lực | \\[F = ma\\] |\n| Công | $$A = |F|s$$ |\n\n$$P = mg$$',
    );
    expect(shown.cells).toEqual(['Lực', 'F = ma', 'Công', 'A = |F|s']);
    expect(shown.formulas).toEqual(['F = ma', 'A = |F|s', 'P = mg']);
    expect(shown.display).toBe(1);
  });

  it('a display formula that a line starting with "|" opens and a later one closes is a block', () => {
    const shown = drawn(
      '|F| tính bởi \\[\nF = ma\n\\]\nVới **m = 2 kg** và a = 3 m/s² thì\n\\[\nF = 6\n\\]\nĐáp số: 6 N.',
    );
    expect(shown.formulas).toEqual(['F = ma', 'F = 6']);
    expect(shown.display).toBe(2);
    expect(shown.strong).toEqual(['m = 2 kg']);
    expect(shown.text).not.toContain('$$');
  });

  it('a table keeps the dollar signs of prices apart and those typed as code', () => {
    const shown = drawn(
      '| Giá A ($) | Giá B ($) | Mã |\n|---|---|---|\n| $0.10 | $0.12 | `$$x$$` |\n| 5$ | 6 $ | $|x|$ |\n| $5 | $P$ | $P(A | B)$ |',
    );
    expect(shown.cells).toEqual([
      '$0.10',
      '$0.12',
      '$$x$$',
      '5$',
      '6 $',
      '|x|',
      '$5',
      'P',
      'P(A | B)',
    ]);
    expect(shown.code).toEqual(['$$x$$']);
    expect(shown.text).toContain('Giá A ($)Giá B ($)Mã');
  });

  it('marks still open (an answer coming in) and long lines without spaces are drawn at once', () => {
    // With two ways to read a formula inside bold, 22 of them after an open ** took 36 s.
    const open = `**Ta có ${'$a$, '.repeat(22)}`;
    const start = performance.now();
    for (const line of [open, '**a'.repeat(6000), '\\('.repeat(9000), '$'.repeat(18000)])
      drawn(line);
    expect(performance.now() - start).toBeLessThan(10000);
  });
});
