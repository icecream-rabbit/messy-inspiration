import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { splitTextBySearchQuery } from '../../utils/archiveSearch';
import { copyTextToClipboard } from '../../utils/clipboard';

export interface SearchHighlightContext {
  query: string;
  activeMatchGlobalIndex: number;
  counterRef: { current: number };
  caseSensitive?: boolean;
}

interface ReadableMessageBodyProps {
  content: string;
  className?: string;
  inverted?: boolean;
  presentationMode?: 'standard' | 'beautified';
  highlightQuery?: string;
  activeMatchGlobalIndex?: number;
  matchCounterRef?: { current: number };
  caseSensitive?: boolean;
}

const SAFE_URL_RE = /^https?:\/\/\S+$/i;

/**
 * Splits a Markdown table row into individual cells while respecting escaped pipes (`\|`)
 * and preserving empty interior/trailing cells accurately.
 */
function splitMarkdownTableRow(rawLine: string): string[] {
  let line = rawLine.trim();
  const hasLeadingBorder = line.startsWith('|');
  if (hasLeadingBorder) line = line.slice(1);
  if (hasLeadingBorder && line.endsWith('|') && !line.endsWith('\\|')) {
    line = line.slice(0, -1);
  }

  const cells: string[] = [];
  let current = '';
  for (let idx = 0; idx < line.length; idx++) {
    const ch = line[idx];
    if (ch === '\\' && idx + 1 < line.length && line[idx + 1] === '|') {
      current += '|';
      idx += 1;
      continue;
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function isMarkdownTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') && !trimmed.includes('-')) return false;
  const cells = splitMarkdownTableRow(trimmed);
  if (cells.length === 0) return false;
  return cells.every((cell) => /^:?-{2,}:?$/.test(cell.replace(/\s+/g, '')));
}

function parseTableAlignments(
  separatorLine: string,
  colCount: number
): Array<'left' | 'center' | 'right'> {
  const cells = splitMarkdownTableRow(separatorLine);
  return Array.from({ length: colCount }, (_, idx) => {
    const token = (cells[idx] ?? '').replace(/\s+/g, '');
    const startsColon = token.startsWith(':');
    const endsColon = token.endsWith(':');
    if (startsColon && endsColon) return 'center';
    if (endsColon) return 'right';
    return 'left';
  });
}

function isMarkdownTableStartAt(lines: string[], idx: number): boolean {
  if (idx + 1 >= lines.length) return false;
  const headerLine = lines[idx].trim();
  const sepLine = lines[idx + 1].trim();
  if (!headerLine.includes('|') || !sepLine.includes('|')) return false;
  if (!isMarkdownTableSeparatorLine(sepLine)) return false;
  const headerCells = splitMarkdownTableRow(headerLine);
  const sepCells = splitMarkdownTableRow(sepLine);
  return headerCells.length >= 2 && sepCells.length === headerCells.length;
}

const LIST_ITEM_RE = /^([ \t]*)([-*•]|\d+[.)])\s+(.*)$/;

interface ListTreeNode {
  ordered: boolean;
  indent: number;
  text: string;
  children: ListTreeNode[];
}

function measureIndentWidth(ws: string): number {
  let width = 0;
  for (const ch of ws) {
    width += ch === '\t' ? 2 : 1;
  }
  return width;
}

/**
 * Builds a properly nested list tree from consecutive Markdown list lines
 * using leading whitespace indentation (supports 2-space, 4-space, tab, and mixed ul/ol).
 */
function parseNestedListTree(lines: string[], startIdx: number): {
  roots: ListTreeNode[];
  nextIdx: number;
} {
  const roots: ListTreeNode[] = [];
  const stack: ListTreeNode[] = [];
  let i = startIdx;

  while (i < lines.length) {
    const match = lines[i].match(LIST_ITEM_RE);
    if (!match) break;

    const indent = measureIndentWidth(match[1]);
    const ordered = /^\d+[.)]$/.test(match[2]);
    const node: ListTreeNode = {
      ordered,
      indent,
      text: match[3],
      children: [],
    };

    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }

    if (stack.length === 0) {
      roots.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }
    stack.push(node);
    i += 1;
  }

  return { roots, nextIdx: i };
}

function renderHighlightedSegments(
  text: string,
  keyPrefix: string,
  inverted: boolean,
  highlight?: SearchHighlightContext
): React.ReactNode {
  if (!text || !highlight || !highlight.query.trim()) {
    return text;
  }

  const segments = splitTextBySearchQuery(text, highlight.query, {
    caseSensitive: highlight.caseSensitive,
  });
  if (segments.length === 1 && !segments[0].isMatch) {
    return text;
  }

  return segments.map((seg, idx) => {
    if (!seg.isMatch) {
      return <React.Fragment key={`${keyPrefix}_t_${idx}`}>{seg.text}</React.Fragment>;
    }
    const matchIndex = highlight.counterRef.current++;
    const isActive =
      highlight.activeMatchGlobalIndex >= 0 &&
      matchIndex === highlight.activeMatchGlobalIndex;

    return (
      <mark
        key={`${keyPrefix}_m_${idx}`}
        data-search-match-index={matchIndex}
        data-active-match={isActive ? 'true' : undefined}
        className={
          isActive
            ? 'bg-orange-400 text-[#1E1F1C] dark:bg-amber-300 dark:text-[#141513] ring-2 ring-orange-600/80 dark:ring-amber-100/90 rounded-[2px] px-[1px] font-medium'
            : inverted
              ? 'bg-amber-300/85 text-[#1E1F1C] rounded-[2px] px-[1px]'
              : 'bg-amber-200/90 text-[#1E1F1C] dark:bg-amber-500/35 dark:text-amber-100 rounded-[2px] px-[1px]'
        }
      >
        {seg.text}
      </mark>
    );
  });
}

/**
 * Renders untouched plain text (e.g. Original / Raw Source view) with safe inline
 * search highlighting and responsive wrapping. Zero dangerouslySetInnerHTML.
 */
export const HighlightedPlainText: React.FC<{
  text: string;
  inverted?: boolean;
  highlightQuery?: string;
  activeMatchGlobalIndex?: number;
  matchCounterRef?: { current: number };
  caseSensitive?: boolean;
  className?: string;
}> = ({
  text,
  inverted = false,
  highlightQuery = '',
  activeMatchGlobalIndex = -1,
  matchCounterRef,
  caseSensitive = false,
  className = '',
}) => {
  const localCounter = { current: 0 };
  const highlight: SearchHighlightContext | undefined = highlightQuery.trim()
    ? {
        query: highlightQuery,
        activeMatchGlobalIndex,
        counterRef: matchCounterRef ?? localCounter,
        caseSensitive,
      }
    : undefined;

  return (
    <span className={`whitespace-pre-wrap wrap-anywhere ${className}`}>
      {renderHighlightedSegments(text, 'raw', inverted, highlight)}
    </span>
  );
};

function renderInlineMarkdown(
  text: string,
  keyPrefix: string,
  inverted: boolean,
  highlight?: SearchHighlightContext
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches: [label](url), `code`, ***bold+italic***, **bold**, __bold__, ~~strike~~, *italic*, _italic_
  const tokenRe =
    /(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|`[^`\n]+`|\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\*[^*\n]+\*|(?<!\w)_[^_\n]+_(?!\w))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <React.Fragment key={`${keyPrefix}_p_${idx++}`}>
          {renderHighlightedSegments(
            text.slice(lastIndex, match.index),
            `${keyPrefix}_pt_${idx}`,
            inverted,
            highlight
          )}
        </React.Fragment>
      );
    }
    const token = match[0];
    const tokenKey = `${keyPrefix}_${idx++}`;

    if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (linkMatch && SAFE_URL_RE.test(linkMatch[2])) {
        nodes.push(
          <a
            key={tokenKey}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline underline-offset-2 break-all ${
              inverted
                ? 'text-white decoration-white/60 hover:decoration-white'
                : 'text-[#2F5E4E] dark:text-[#78C4A8] hover:opacity-80'
            }`}
          >
            {renderHighlightedSegments(
              linkMatch[1],
              `${tokenKey}_lnk`,
              inverted,
              highlight
            )}
          </a>
        );
      } else {
        nodes.push(
          <React.Fragment key={tokenKey}>
            {renderHighlightedSegments(token, `${tokenKey}_raw`, inverted, highlight)}
          </React.Fragment>
        );
      }
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={tokenKey}
          className={`px-1.5 py-0.5 rounded text-[0.88em] font-mono break-all ${
            inverted
              ? 'bg-white/18 text-white'
              : 'bg-[#ECE9E1] dark:bg-white/10 text-[#1E1F1C] dark:text-[#ECEAE4]'
          }`}
        >
          {renderHighlightedSegments(
            token.slice(1, -1),
            `${tokenKey}_code`,
            inverted,
            highlight
          )}
        </code>
      );
    } else if (token.startsWith('***') && token.endsWith('***')) {
      nodes.push(
        <strong key={tokenKey} className="font-semibold italic">
          {renderHighlightedSegments(
            token.slice(3, -3),
            `${tokenKey}_bi`,
            inverted,
            highlight
          )}
        </strong>
      );
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      nodes.push(
        <strong key={tokenKey} className="font-semibold">
          {renderHighlightedSegments(
            token.slice(2, -2),
            `${tokenKey}_b`,
            inverted,
            highlight
          )}
        </strong>
      );
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      nodes.push(
        <del key={tokenKey} className="line-through opacity-75">
          {renderHighlightedSegments(
            token.slice(2, -2),
            `${tokenKey}_s`,
            inverted,
            highlight
          )}
        </del>
      );
    } else if (
      (token.startsWith('*') && token.endsWith('*')) ||
      (token.startsWith('_') && token.endsWith('_'))
    ) {
      nodes.push(
        <em key={tokenKey} className="italic">
          {renderHighlightedSegments(
            token.slice(1, -1),
            `${tokenKey}_i`,
            inverted,
            highlight
          )}
        </em>
      );
    } else {
      nodes.push(
        <React.Fragment key={tokenKey}>
          {renderHighlightedSegments(token, `${tokenKey}_o`, inverted, highlight)}
        </React.Fragment>
      );
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(
      <React.Fragment key={`${keyPrefix}_tail`}>
        {renderHighlightedSegments(
          text.slice(lastIndex),
          `${keyPrefix}_tail_s`,
          inverted,
          highlight
        )}
      </React.Fragment>
    );
  }
  return nodes;
}

const CodeBlockView: React.FC<{
  lang: string;
  code: string;
  renderedCode: React.ReactNode;
  inverted: boolean;
  beautified: boolean;
}> = ({ lang, code, renderedCode, inverted, beautified }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(code);
    if (ok) {
      setCopied(true);
      if (typeof window !== 'undefined') {
        window.setTimeout(() => setCopied(false), 1600);
      }
    }
  };

  return (
    <div
      className={`my-2.5 rounded-lg border overflow-hidden max-w-full ${
        inverted
          ? 'bg-black/25 border-white/20'
          : beautified
            ? 'bg-[#F2F0EA] dark:bg-[#121311] border-[#1E1F1C]/14 dark:border-white/14'
            : 'bg-[#F3F1EB] dark:bg-[#141513] border-[#1E1F1C]/10 dark:border-white/10'
      }`}
    >
      {(lang || beautified) && (
        <div
          className={`flex items-center justify-between gap-2 px-3 py-1.5 text-[10.5px] font-mono border-b ${
            inverted
              ? 'border-white/15 text-white/80 bg-white/5'
              : 'border-[#1E1F1C]/10 dark:border-white/10 text-[#6E6C66] dark:text-[#9D9A93] bg-[#EAE6DC]/60 dark:bg-white/[0.03]'
          }`}
        >
          <span>{lang || 'code'}</span>
          {beautified && (
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-black/8 dark:hover:bg-white/10 transition-colors cursor-pointer font-sans text-[10.5px]"
              aria-label="Copy code"
            >
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          )}
        </div>
      )}
      <pre className="p-3 overflow-x-auto text-[12.5px] leading-relaxed font-mono whitespace-pre max-w-full">
        <code>{renderedCode}</code>
      </pre>
    </div>
  );
};

function renderListTree(
  nodes: ListTreeNode[],
  keyPrefix: string,
  depth: number,
  inverted: boolean,
  beautified: boolean,
  highlight?: SearchHighlightContext
): React.ReactNode {
  if (nodes.length === 0) return null;

  // Group contiguous siblings sharing ordered vs unordered tag
  const groups: Array<{ ordered: boolean; items: ListTreeNode[] }> = [];
  for (const node of nodes) {
    const last = groups[groups.length - 1];
    if (last && last.ordered === node.ordered) {
      last.items.push(node);
    } else {
      groups.push({ ordered: node.ordered, items: [node] });
    }
  }

  return groups.map((group, gIdx) => {
    const depthUlClass =
      depth === 0 ? 'list-disc' : depth === 1 ? 'list-[circle]' : 'list-[square]';
    const depthOlClass =
      depth === 0 ? 'list-decimal' : depth === 1 ? 'list-[lower-alpha]' : 'list-[lower-roman]';
    const spacingClass = beautified ? 'space-y-1.5' : 'space-y-1';
    const marginClass = depth === 0 ? (beautified ? 'my-2' : 'my-1') : 'mt-1.5 mb-0.5';

    const children = group.items.map((item, idx) => (
      <li key={`${keyPrefix}_${gIdx}_${idx}`} className="wrap-anywhere pl-0.5">
        {renderInlineMarkdown(
          item.text,
          `${keyPrefix}_${gIdx}_${idx}`,
          inverted,
          highlight
        )}
        {item.children.length > 0 &&
          renderListTree(
            item.children,
            `${keyPrefix}_${gIdx}_${idx}_sub`,
            depth + 1,
            inverted,
            beautified,
            highlight
          )}
      </li>
    ));

    if (group.ordered) {
      return (
        <ol
          key={`${keyPrefix}_ol_${gIdx}`}
          className={`${depthOlClass} pl-5 ${spacingClass} ${marginClass} min-w-0`}
        >
          {children}
        </ol>
      );
    }
    return (
      <ul
        key={`${keyPrefix}_ul_${gIdx}`}
        className={`${depthUlClass} pl-5 ${spacingClass} ${marginClass} min-w-0`}
      >
        {children}
      </ul>
    );
  });
}

/**
 * Safe React Markdown renderer (no dangerouslySetInnerHTML).
 * Supports h1-h6 hierarchy, nested ul/ol lists, blockquotes, responsive GFM tables
 * (with alignment, empty cell preservation, and escaped pipes), inline code,
 * fenced code blocks (with copy header in beautified mode), rich emphasis,
 * safe external links, and in-conversation search highlights.
 */
export const ReadableMessageBody: React.FC<ReadableMessageBodyProps> = ({
  content,
  className = '',
  inverted = false,
  presentationMode = 'standard',
  highlightQuery = '',
  activeMatchGlobalIndex = -1,
  matchCounterRef,
  caseSensitive = false,
}) => {
  const normalized = (content ?? '').replace(/\r\n/g, '\n');
  if (!normalized.trim()) return null;

  const beautified = presentationMode === 'beautified';
  const localCounter = { current: 0 };
  const highlight: SearchHighlightContext | undefined = highlightQuery.trim()
    ? {
        query: highlightQuery,
        activeMatchGlobalIndex,
        counterRef: matchCounterRef ?? localCounter,
        caseSensitive,
      }
    : undefined;

  // Split by fenced code blocks first
  const segments = normalized.split(/(```[\s\S]*?```)/g);
  const blocks: React.ReactNode[] = [];

  segments.forEach((segment, segIdx) => {
    if (!segment) return;

    if (segment.startsWith('```') && segment.endsWith('```')) {
      const inner = segment.slice(3, -3);
      const newlineIdx = inner.indexOf('\n');
      const lang = newlineIdx >= 0 ? inner.slice(0, newlineIdx).trim() : '';
      const code = newlineIdx >= 0 ? inner.slice(newlineIdx + 1) : inner;

      const renderedCode = renderHighlightedSegments(
        code,
        `code_${segIdx}`,
        inverted,
        highlight
      );

      blocks.push(
        <CodeBlockView
          key={`code_${segIdx}`}
          lang={lang}
          code={code}
          renderedCode={renderedCode}
          inverted={inverted}
          beautified={beautified}
        />
      );
      return;
    }

    const lines = segment.split('\n');
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // Horizontal rule
      if (/^([-*_]){3,}$/.test(trimmed)) {
        blocks.push(
          <hr
            key={`hr_${segIdx}_${i}`}
            className={`my-3 border-0 border-t ${
              inverted
                ? 'border-white/25'
                : 'border-[#1E1F1C]/12 dark:border-white/12'
            }`}
          />
        );
        i++;
        continue;
      }

      // Markdown table (contained horizontal scroll; never clips columns or forces page scroll)
      if (isMarkdownTableStartAt(lines, i)) {
        const headerCells = splitMarkdownTableRow(lines[i]);
        const colCount = headerCells.length;
        const alignments = parseTableAlignments(lines[i + 1], colCount);
        i += 2;
        const bodyRows: string[][] = [];
        while (i < lines.length) {
          const rowLine = lines[i].trim();
          if (!rowLine || !rowLine.includes('|')) break;
          if (isMarkdownTableSeparatorLine(rowLine)) break;
          const rawCells = splitMarkdownTableRow(rowLine);
          const normalizedRow = Array.from({ length: colCount }, (_, cIdx) =>
            cIdx < rawCells.length ? rawCells[cIdx] : ''
          );
          bodyRows.push(normalizedRow);
          i++;
        }

        const alignClass = (al: 'left' | 'center' | 'right') =>
          al === 'center' ? 'text-center' : al === 'right' ? 'text-right' : 'text-left';

        blocks.push(
          <div
            key={`tbl_${segIdx}_${i}`}
            className={`my-3 w-full max-w-full overflow-x-auto rounded-lg border shadow-2xs ${
              inverted
                ? 'border-white/25 bg-black/15'
                : 'border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#171816]'
            }`}
          >
            <table className="min-w-full border-collapse text-[12.5px] leading-snug">
              <thead>
                <tr
                  className={
                    inverted
                      ? 'bg-white/14 border-b border-white/20'
                      : beautified
                        ? 'bg-[#EAE6DC]/90 dark:bg-[#262925] border-b border-[#1E1F1C]/15 dark:border-white/15'
                        : 'bg-[#F3F1EB] dark:bg-[#232522] border-b border-[#1E1F1C]/12 dark:border-white/12'
                  }
                >
                  {headerCells.map((cell, cIdx) => (
                    <th
                      key={cIdx}
                      scope="col"
                      className={`px-3 py-2 font-semibold align-top whitespace-normal wrap-anywhere min-w-[78px] border-r last:border-r-0 ${
                        inverted
                          ? 'text-white border-white/15'
                          : 'text-[#1E1F1C] dark:text-[#ECEAE4] border-[#1E1F1C]/10 dark:border-white/10'
                      } ${alignClass(alignments[cIdx])}`}
                    >
                      {cell
                        ? renderInlineMarkdown(
                            cell,
                            `th_${segIdx}_${i}_${cIdx}`,
                            inverted,
                            highlight
                          )
                        : '\u00A0'}
                    </th>
                  ))}
                </tr>
              </thead>
              {bodyRows.length > 0 && (
                <tbody>
                  {bodyRows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className={`border-b last:border-b-0 ${
                        inverted
                          ? 'border-white/12 even:bg-white/5'
                          : 'border-[#1E1F1C]/8 dark:border-white/8 even:bg-[#FAF9F5]/90 dark:even:bg-white/[0.025]'
                      }`}
                    >
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`px-3 py-2 align-top whitespace-normal wrap-anywhere min-w-[78px] border-r last:border-r-0 ${
                            inverted
                              ? 'text-white/95 border-white/12'
                              : 'text-[#2B2C29] dark:text-[#DDD9D0] border-[#1E1F1C]/8 dark:border-white/8'
                          } ${alignClass(alignments[cIdx])}`}
                        >
                          {cell
                            ? renderInlineMarkdown(
                                cell,
                                `td_${segIdx}_${i}_${rIdx}_${cIdx}`,
                                inverted,
                                highlight
                              )
                            : '\u00A0'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
          </div>
        );
        continue;
      }

      // Headings (h1 - h6)
      const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const text = headingMatch[2];
        const headingClasses = beautified
          ? level === 1
            ? 'text-[18px] font-bold mt-4 mb-1.5 pb-1 border-b border-[#1E1F1C]/12 dark:border-white/12 text-[#161715] dark:text-[#F4F2EC]'
            : level === 2
              ? 'text-[16px] font-bold mt-3.5 mb-1.5 pb-0.5 border-b border-[#1E1F1C]/8 dark:border-white/8 text-[#1C1D1A] dark:text-[#F0EEE8]'
              : level === 3
                ? 'text-[14.5px] font-semibold mt-3 mb-1 text-[#2F5E4E] dark:text-[#86C7AF]'
                : 'text-[13.5px] font-semibold mt-2 mb-0.5 text-[#3B3C38] dark:text-[#D5D1C7]'
          : level === 1
            ? 'text-[16px] font-semibold mt-3 mb-1'
            : level === 2
              ? 'text-[15px] font-semibold mt-2.5 mb-1'
              : 'text-[14px] font-semibold mt-2 mb-0.5';
        blocks.push(
          <div
            key={`h_${segIdx}_${i}`}
            role="heading"
            aria-level={level}
            className={`${headingClasses} wrap-anywhere`}
          >
            {renderInlineMarkdown(text, `h_${segIdx}_${i}`, inverted, highlight)}
          </div>
        );
        i++;
        continue;
      }

      // Blockquote
      if (trimmed.startsWith('> ')) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('> ')) {
          quoteLines.push(lines[i].trim().slice(2));
          i++;
        }
        blocks.push(
          <blockquote
            key={`bq_${segIdx}_${i}`}
            className={`rounded-r-md border-l-[3px] space-y-1 text-[13px] ${
              beautified ? 'px-3.5 py-2 my-2' : 'pl-3'
            } ${
              inverted
                ? 'border-white/45 bg-white/10 text-white/95'
                : beautified
                  ? 'border-[#2F5E4E]/60 bg-[#F0F5F2]/80 dark:bg-[#1E2A25]/60 text-[#3F403B] dark:text-[#CFCBC2]'
                  : 'border-[#2F5E4E]/45 text-[#4F4D47] dark:text-[#C2BEB5]'
            }`}
          >
            {quoteLines.map((ql, qIdx) => (
              <p key={qIdx} className="wrap-anywhere">
                {renderInlineMarkdown(
                  ql,
                  `bq_${segIdx}_${i}_${qIdx}`,
                  inverted,
                  highlight
                )}
              </p>
            ))}
          </blockquote>
        );
        continue;
      }

      // Nested unordered / ordered list tree (preserves leading indentation)
      if (LIST_ITEM_RE.test(line)) {
        const { roots, nextIdx } = parseNestedListTree(lines, i);
        blocks.push(
          <React.Fragment key={`lst_${segIdx}_${i}`}>
            {renderListTree(
              roots,
              `lst_${segIdx}_${i}`,
              0,
              inverted,
              beautified,
              highlight
            )}
          </React.Fragment>
        );
        i = nextIdx;
        continue;
      }

      // Paragraph (group consecutive non-empty plain lines)
      const paraLines: string[] = [];
      while (i < lines.length) {
        const cur = lines[i];
        const curTrim = cur.trim();
        if (
          !curTrim ||
          /^#{1,6}\s+/.test(curTrim) ||
          LIST_ITEM_RE.test(cur) ||
          curTrim.startsWith('> ') ||
          /^([-*_]){3,}$/.test(curTrim) ||
          isMarkdownTableStartAt(lines, i)
        ) {
          break;
        }
        paraLines.push(cur);
        i++;
      }

      blocks.push(
        <p
          key={`p_${segIdx}_${i}`}
          className={`wrap-anywhere ${beautified ? 'leading-[1.72]' : ''}`}
        >
          {paraLines.map((pl, pIdx) => (
            <React.Fragment key={pIdx}>
              {pIdx > 0 && <br />}
              {renderInlineMarkdown(
                pl,
                `p_${segIdx}_${i}_${pIdx}`,
                inverted,
                highlight
              )}
            </React.Fragment>
          ))}
        </p>
      );
    }
  });

  return (
    <div
      className={`${
        beautified ? 'space-y-3 text-[14px] leading-[1.72]' : 'space-y-2 text-[13.5px] leading-relaxed'
      } min-w-0 max-w-full ${className}`}
    >
      {blocks}
    </div>
  );
};
