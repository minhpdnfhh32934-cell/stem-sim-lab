import { Fragment, type ReactNode } from 'react';
import { Equation } from '@/science-card/Equation';
import { displayDelimiters, inlineDelimiters, outsideFences, parseMessage } from './messageParse';

/** Bold around a formula ("**$\Sigma F$ (Tổng hợp lực):**"), formulas included whole. */
const BOLD_WITH_MATH = /(\*\*[^*\n]*\$[^$\n]+?\$[^*\n]*\*\*)/g;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  // Bold around a formula first: split by the math below, its ** pair would fall in two pieces
  // and show as typed (machine B's sweep 19/11/2026, V2).
  const bold = text.split(BOLD_WITH_MATH);
  if (bold.length > 1) {
    return bold.flatMap((part, i): ReactNode[] =>
      i % 2 === 1
        ? [
            <strong key={`${keyPrefix}-bm${i}`}>
              {renderInline(part.slice(2, -2), `${keyPrefix}-bm${i}`)}
            </strong>,
          ]
        : renderInline(part, `${keyPrefix}-bm${i}`),
    );
  }
  // Inline math first so its $ and * never become emphasis.
  const out: ReactNode[] = [];
  const mathSplit = text.split(/(\$[^$\n]+?\$)/g);
  let mathIndex = 0;
  for (const chunk of mathSplit) {
    if (chunk.startsWith('$') && chunk.endsWith('$') && chunk.length >= 3) {
      out.push(
        <Equation key={`${keyPrefix}-m${mathIndex++}`} tex={chunk.slice(1, -1)} display={false} />,
      );
      continue;
    }
    out.push(...renderSpans(chunk, `${keyPrefix}-t${mathIndex}`));
    mathIndex++;
  }
  return out;
}

/** "vi.wikipedia.org" for a link, so the learner sees where it would lead. */
function linkHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function renderSpans(text: string, keyPrefix: string): ReactNode[] {
  // `code` → **bold** → *italic* → [links](http…). React escapes the text itself.
  const out: ReactNode[] = [];
  const codeSplit = text.split(/(`[^`]+?`)/g);
  codeSplit.forEach((chunk, i) => {
    if (chunk.startsWith('`') && chunk.endsWith('`') && chunk.length >= 3) {
      out.push(<code key={`${keyPrefix}-c${i}`}>{chunk.slice(1, -1)}</code>);
      return;
    }
    // A single star may stand inside: "**W = 2*3 = 6 J**", "**Nếu *không* làm**".
    const boldSplit = chunk.split(/(\*\*(?=\S)[^\n]*?\S\*\*(?!\*))/g);
    boldSplit.forEach((part, j) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length >= 5) {
        out.push(
          <strong key={`${keyPrefix}-b${i}-${j}`}>
            {renderEmphasis(part.slice(2, -2), `${keyPrefix}-b${i}-${j}`)}
          </strong>,
        );
        return;
      }
      const linkSplit = part.split(/(\[[^\]]*?\]\(https?:\/\/[^)\s]+?\))/g);
      linkSplit.forEach((piece, k) => {
        const link = /^\[([^\]]*?)\]\((https?:\/\/[^)\s]+?)\)$/.exec(piece);
        if (link) {
          // An AI-written link is never clickable (audit SEC-03): text from Wikipedia or an
          // imported file could make the AI point anywhere. The learner sees where it leads and
          // can copy it; pages outside the app open only through KnownPageLink's fixed list.
          const url = link[2] ?? '';
          out.push(
            <span key={`${keyPrefix}-l${i}-${j}-${k}`} className="chat-message__link" title={url}>
              {renderEmphasis(link[1] ?? '', `${keyPrefix}-l${i}-${j}-${k}`)}{' '}
              <span className="chat-message__url">({linkHost(url)})</span>
            </span>,
          );
        } else {
          out.push(
            <Fragment key={`${keyPrefix}-x${i}-${j}-${k}`}>
              {renderEmphasis(piece, `${keyPrefix}-x${i}-${j}-${k}`)}
            </Fragment>,
          );
        }
      });
    });
  });
  return out;
}

/**
 * *italic*, never a multiplication: the opening star may not follow a letter, a digit or a closing
 * bracket nor stand before a space; the closing one may not stand before a letter, a digit or "(".
 */
const ITALIC = /(?<![\p{L}\p{N})\]*])(\*(?=[^\s*])[^*\n]*?(?<=[^\s*])\*)(?![\p{L}\p{N}(*])/gu;

function renderEmphasis(text: string, keyPrefix: string): ReactNode {
  const split = text.split(ITALIC);
  if (split.length === 1) return text;
  return split.map((part, i) =>
    i % 2 === 1 ? (
      <em key={`${keyPrefix}-e${i}`}>{part.slice(1, -1)}</em>
    ) : (
      <Fragment key={`${keyPrefix}-e${i}`}>{part}</Fragment>
    ),
  );
}

/** Under a table's first row: "|---|:--:|". */
const TABLE_RULE = /^\|[\s:|-]*-[\s:|-]*$/;
const BAR = '\uE001';

/** The cells of "| a | b |"; a bar inside a formula ("$|x|$") or written "\|" is text. */
function tableCells(row: string): string[] {
  return row
    .trim()
    .replace(/\$[^$\n]+\$/g, (tex) => tex.replaceAll('|', BAR))
    .replaceAll('\\|', BAR)
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.replaceAll(BAR, '|').trim());
}

function renderTable(rows: string[], key: string): ReactNode {
  const row = (line: string, r: number, Cell: 'th' | 'td') => (
    <tr key={r}>
      {tableCells(line).map((cell, c) => (
        <Cell key={c}>{renderInline(cell, `${key}-${r}-${c}`)}</Cell>
      ))}
    </tr>
  );
  return (
    <div key={key} className="msg-table">
      <table>
        <thead>{row(rows[0] ?? '', 0, 'th')}</thead>
        <tbody>{rows.slice(2).map((line, r) => row(line, r + 1, 'td'))}</tbody>
      </table>
    </div>
  );
}

function renderMdLines(lines: string[], keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  // A numbered list keeps its numbers ("Bước 3" after a formula between the steps is still 3).
  let list: { start: number | null; items: string[] } | null = null;
  const flushList = () => {
    if (list) {
      const { start, items } = list;
      list = null;
      const Tag = start === null ? 'ul' : 'ol';
      out.push(
        <Tag
          key={`${keyPrefix}-ul${out.length}`}
          className="msg-list"
          {...(start !== null && start !== 1 ? { start } : {})}
        >
          {items.map((item, i) => (
            <li key={i}>{renderInline(item, `${keyPrefix}-li${out.length}-${i}`)}</li>
          ))}
        </Tag>,
      );
    }
  };
  /** The line after the last table drawn. */
  let tableEnd = 0;
  lines.forEach((line, i) => {
    if (i < tableEnd) return;
    const trimmed = line.trim();
    if (trimmed.startsWith('|') && TABLE_RULE.test(lines[i + 1]?.trim() ?? '')) {
      flushList();
      tableEnd = i + 2;
      while (lines[tableEnd]?.trim().startsWith('|')) tableEnd++;
      out.push(renderTable(lines.slice(i, tableEnd), `${keyPrefix}-tb${i}`));
      return;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flushList();
      const level = heading[1]?.length ?? 3;
      const Tag = level === 1 ? 'h2' : level === 2 ? 'h3' : 'h4';
      out.push(
        <Tag key={`${keyPrefix}-h${i}`} className="msg-heading">
          {/* "# # Rơi Tự Do" (E2B, #342): the second mark is not a word. */}
          {renderInline((heading[2] ?? '').replace(/^#+\s*/u, ''), `${keyPrefix}-h${i}`)}
        </Tag>,
      );
      return;
    }
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      flushList();
      out.push(<hr key={`${keyPrefix}-hr${i}`} className="msg-hr" />);
      return;
    }
    const dashItem = /^[-*]\s+(.*)$/.exec(trimmed)?.[1];
    const numbered = dashItem === undefined ? /^(\d+)[.)]\s+([\s\S]*)$/.exec(trimmed) : null;
    const itemText = dashItem ?? numbered?.[2] ?? null;
    if (itemText !== null) {
      const start = numbered ? Number(numbered[1]) : null;
      // A bullet after numbered steps (or the reverse) starts a list of its own.
      if (list && (list.start === null) !== (start === null)) flushList();
      (list ??= { start, items: [] }).items.push(itemText);
      return;
    }
    if (trimmed.startsWith('> ')) {
      flushList();
      out.push(
        <blockquote key={`${keyPrefix}-q${i}`} className="msg-quote">
          {renderInline(trimmed.slice(2), `${keyPrefix}-q${i}`)}
        </blockquote>,
      );
      return;
    }
    if (trimmed === '') {
      flushList();
      return;
    }
    flushList();
    out.push(
      <p key={`${keyPrefix}-p${i}`} className="msg-paragraph">
        {renderInline(trimmed, `${keyPrefix}-p${i}`)}
      </p>,
    );
  });
  flushList();
  return out;
}

/**
 * Renders an assistant answer the way learners expect from a chat app: headings,
 * lists, code frames and KaTeX formulas instead of raw markdown/TeX. Everything
 * comes from parsed parts (React escapes text; only KaTeX emits HTML for the
 * formula itself), so a hostile answer cannot inject markup.
 */
export function MessageBody({ content }: { content: string }) {
  // Here, not in parseMessage: the board looks its lines up in the answer as it was written.
  const blocks = parseMessage(outsideFences(displayDelimiters(content), inlineDelimiters));
  return (
    <>
      {blocks.map((block, i) => {
        if (block.kind === 'code') {
          return (
            <figure key={i} className="msg-code">
              {block.lang && <figcaption className="msg-code__lang">{block.lang}</figcaption>}
              <pre className="msg-code__body">
                <code>{block.code}</code>
              </pre>
            </figure>
          );
        }
        if (block.kind === 'math') {
          return (
            <div key={i} className="msg-math">
              <Equation tex={block.tex} display />
            </div>
          );
        }
        return <Fragment key={i}>{renderMdLines(block.lines, `b${i}`)}</Fragment>;
      })}
    </>
  );
}
