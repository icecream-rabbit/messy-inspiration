import {
  ArchiveBeautifiedData,
  ArchiveBeautifiedStats,
  ArchiveBeautifiedTurn,
  ArchiveMessage,
  ArchiveRecord,
  ArchiveTableSourceMap,
  ArchiveWordingAudit,
  BeautifyProvenance,
} from '../types/models';
import {
  parseTurnArray,
  resolveReadableArchiveTranscript,
  unescapeLiteralNewlines,
} from '../utils/conversationFormatter';

interface FormatBlockStats {
  headingsCount: number;
  listsCount: number;
  quotesCount: number;
  tablesCount: number;
  codeBlocksCount: number;
  ambiguousParagraphsPreserved: number;
  ambiguousTablesPreserved: number;
}

const FULLWIDTH_DIGIT_MAP: Record<string, string> = {
  '０': '0',
  '１': '1',
  '２': '2',
  '３': '3',
  '４': '4',
  '５': '5',
  '６': '6',
  '７': '7',
  '８': '8',
  '９': '9',
};

function normalizeDigits(raw: string): string {
  return raw.replace(/[０-９]/g, (ch) => FULLWIDTH_DIGIT_MAP[ch] ?? ch);
}

const BULLET_MARKER_RE = /^([•・–▪◦●]|[-*])\s+(.*)$/;
const CJK_MIDDOT_BULLET_RE = /^(・)([^\s・].*)$/;
const ORDERED_MARKER_RE = /^([0-9０-９]{1,3})([.)、．])\s*(.*)$/;
const PAREN_ORDERED_MARKER_RE = /^\(([0-9０-９]{1,3})\)\s+(.*)$/;
const QUOTE_MARKER_RE = /^(?:([>])\s+|([｜])\s*)(.+)$/;
const EXISTING_HEADING_RE = /^(#{1,6})\s+(.+)$/;
const EXPLICIT_SECTION_HEADING_RE =
  /^(第[一二三四五六七八九十百千0-9０-９]+[章節回部篇條項](\s+.*|[:：].*)?|(Part|Chapter|Section|Step|Phase)\s+[0-9IVX]+(\s*[:：\-—].*)?)$/i;
const SENTENCE_END_RE = /[。！？.!?;；,，]$/;
const GREETING_OR_SHORT_REPLY_RE =
  /^(hi|hello|hey|thanks|thank you|ok|okay|yes|no|sure|好的|好|可以|是的|不是|沒問題|謝謝|來|嗨|你好|哈囉|嗯|對|對啊|當然)[!！。.~～?？]*$/i;

// ASCII / Unicode box-drawing border lines (e.g. +---+---+, ┌───┬───┐, ├───┼───┤, └───┴───┘)
const ASCII_BOX_BORDER_RE = /^([+\-=_|┌┐└┘├┤┬┴┼─═╔╗╚╝╠╣╦╩╬]+)$/;
const ASCII_BOX_HAS_INTERSECTION_RE = /[+┬┴┼╦╩╬┌┐└┘├┤╔╗╚╝╠╣]/;
const ASCII_BOX_HAS_HORIZONTAL_RE = /[-=─═]/;

function isAsciiBoxBorderLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 5) return false;
  if (!ASCII_BOX_BORDER_RE.test(trimmed)) return false;
  return (
    ASCII_BOX_HAS_INTERSECTION_RE.test(trimmed) &&
    ASCII_BOX_HAS_HORIZONTAL_RE.test(trimmed)
  );
}

function isUnicodeBoxDataRow(line: string): boolean {
  const trimmed = line.trim();
  return (
    (trimmed.startsWith('│') && trimmed.endsWith('│') && trimmed.length >= 3) ||
    (trimmed.startsWith('║') && trimmed.endsWith('║') && trimmed.length >= 3)
  );
}

function isAnyBoxTableDataRow(line: string): boolean {
  const trimmed = line.trim();
  if (isUnicodeBoxDataRow(trimmed)) return true;
  return trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length >= 3;
}

function splitBoxCells(rawLine: string): string[] {
  const trimmed = rawLine.trim();
  const sepChar =
    trimmed.startsWith('│') ? '│' : trimmed.startsWith('║') ? '║' : '|';
  if (sepChar === '|') {
    return splitPipeCells(trimmed);
  }
  const inner = trimmed.slice(1, trimmed.endsWith(sepChar) ? -1 : undefined);
  return inner.split(sepChar).map((c) => c.trim());
}

/**
 * Normalizes leading indentation of a line (tabs -> 2 spaces) so nested list
 * hierarchy is preserved faithfully instead of being flattened.
 */
function extractNormalizedIndent(line: string): string {
  const m = line.match(/^([ \t]*)/);
  if (!m || !m[1]) return '';
  return m[1].replace(/\t/g, '  ');
}

function isListMarkerLine(trimmed: string): boolean {
  return (
    BULLET_MARKER_RE.test(trimmed) ||
    CJK_MIDDOT_BULLET_RE.test(trimmed) ||
    ORDERED_MARKER_RE.test(trimmed) ||
    PAREN_ORDERED_MARKER_RE.test(trimmed)
  );
}

/**
 * Conservative heuristic for code-like lines when plain text lacks explicit ``` fences.
 * Requires strong structural signals so normal prose is never wrapped in code blocks.
 */
function isStronglyCodeLikeLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/^```/.test(trimmed)) return false;

  // Never misclassify list items or box borders as code
  if (isListMarkerLine(trimmed)) return false;
  if (isAsciiBoxBorderLine(trimmed) || isUnicodeBoxDataRow(trimmed)) return false;

  // Strongly typed / keyword-led code declarations
  if (
    /^(const|let|var|function|async function|class|interface|type|export|import|return|def|from|SELECT|INSERT|UPDATE|DELETE|CREATE TABLE|npm |yarn |pnpm |git |curl |docker )\b/.test(
      trimmed
    )
  ) {
    return true;
  }

  // Indented assignment, brace, or semicolon lines
  const isIndented = /^(\t| {2,})\S/.test(line);
  if (
    isIndented &&
    (/[;{}()[\]=><]|=>|::/.test(trimmed) ||
      /^[a-zA-Z_$][a-zA-Z0-9_$]*\s*:\s*/.test(trimmed))
  ) {
    return true;
  }

  // Closing/opening braces alone
  if (/^[{}[\]];?$/.test(trimmed)) return true;

  // Clear JS/TS/Python/shell assignment or call ending in semicolon
  if (/^[a-zA-Z_$][\w$.]*\s*(\([^)]*\)|=[^=].*);$/.test(trimmed)) return true;

  return false;
}

/**
 * Conservative check for whether a short standalone plain-text line is likely a heading.
 * Ambiguous lines deliberately return `false` so wording stays as an ordinary paragraph.
 */
function isLikelyPlainTextHeading(
  line: string,
  prevLineBlankOrStart: boolean,
  nextLine: string | undefined,
  nextNonEmptyLine: string | undefined
): boolean {
  // Never promote indented lines into headings
  if (/^(\t| {2,})\S/.test(line)) return false;
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (trimmed.length < 2 || trimmed.length > 42) return false;
  if (EXISTING_HEADING_RE.test(trimmed)) return false;
  if (isListMarkerLine(trimmed)) return false;
  if (QUOTE_MARKER_RE.test(trimmed)) return false;
  if (isStronglyCodeLikeLine(line)) return false;
  if (isAsciiBoxBorderLine(trimmed) || isUnicodeBoxDataRow(trimmed)) return false;
  if (GREETING_OR_SHORT_REPLY_RE.test(trimmed)) return false;

  // Must actually introduce following content (never turn the final line into a heading)
  if (!nextNonEmptyLine) return false;

  // Explicit chapter/section markers (e.g., "第一章 霧港", "Section 2: Timeline")
  if (EXPLICIT_SECTION_HEADING_RE.test(trimmed)) {
    return true;
  }

  // Never promote sentences ending with sentence punctuation or trailing comma
  if (SENTENCE_END_RE.test(trimmed)) return false;

  // Short label ending with colon followed immediately or after blank line by content/list
  if (/[:：]$/.test(trimmed) && trimmed.length <= 32 && prevLineBlankOrStart) {
    const nextTrim = nextNonEmptyLine.trim();
    const nextIsStructured = isListMarkerLine(nextTrim) || nextTrim.length >= 8;
    if (nextIsStructured) return true;
  }

  // Blank line before AND blank line after (isolated short title introducing a longer block)
  const nextIsBlank = nextLine !== undefined && nextLine.trim() === '';
  if (
    prevLineBlankOrStart &&
    nextIsBlank &&
    trimmed.length <= 28 &&
    !/[0-9]{4}[/-][0-9]{1,2}/.test(trimmed)
  ) {
    const nextTrim = nextNonEmptyLine.trim();
    const introducesLongerBody =
      nextTrim.length >= trimmed.length + 12 ||
      isListMarkerLine(nextTrim) ||
      nextTrim.length >= 24;
    if (introducesLongerBody) return true;
  }

  return false;
}

/**
 * Splits a pipe-delimited row preserving escaped pipes (`\|`) and empty cells.
 */
function splitPipeCells(rawLine: string): string[] {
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

function isPipeSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = splitPipeCells(trimmed);
  if (cells.length === 0) return false;
  return cells.every((c) => /^:?-{2,}:?$/.test(c.replace(/\s+/g, '')));
}

function isExistingMarkdownTableStart(lines: string[], idx: number): boolean {
  if (idx + 1 >= lines.length) return false;
  const h = lines[idx].trim();
  const s = lines[idx + 1].trim();
  if (!h.includes('|') || !s.includes('|')) return false;
  if (!isPipeSeparatorLine(s)) return false;
  const hCells = splitPipeCells(h);
  const sCells = splitPipeCells(s);
  return hCells.length >= 2 && sCells.length === hCells.length;
}

function escapeCellForMarkdown(cell: string): string {
  return cell.trim().replace(/(?<!\\)\|/g, '\\|');
}

function formatAsMarkdownTable(rows: string[][]): string[] {
  if (rows.length === 0) return [];
  const colCount = rows[0].length;
  const formatRow = (row: string[]) =>
    `| ${Array.from({ length: colCount }, (_, idx) =>
      escapeCellForMarkdown(row[idx] ?? '')
    ).join(' | ')} |`;
  const sep = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`;
  return [formatRow(rows[0]), sep, ...rows.slice(1).map(formatRow)];
}

/**
 * Splits a multi-space aligned line into cells with exact start offsets
 * so we only reconstruct aligned tables when column boundaries line up consistently.
 */
function splitMultiSpaceAlignedLine(
  line: string
): { cells: string[]; offsets: number[] } | null {
  const trimmed = line.trim();
  if (!trimmed || !/ {2,}/.test(line)) return null;
  if (isListMarkerLine(trimmed)) return null;
  if (QUOTE_MARKER_RE.test(trimmed)) return null;
  if (isStronglyCodeLikeLine(line)) return null;
  if (isAsciiBoxBorderLine(trimmed) || isUnicodeBoxDataRow(trimmed)) return null;

  const cells: string[] = [];
  const offsets: number[] = [];
  let i = 0;
  while (i < line.length && line[i] === ' ') i++;
  while (i < line.length) {
    const start = i;
    let end = i;
    while (end < line.length) {
      if (line[end] === ' ' && end + 1 < line.length && line[end + 1] === ' ') {
        break;
      }
      end++;
    }
    const cell = line.slice(start, end).trim();
    if (cell.length > 0) {
      cells.push(cell);
      offsets.push(start);
    }
    i = end;
    while (i < line.length && line[i] === ' ') i++;
  }
  return cells.length >= 2 ? { cells, offsets } : null;
}

function buildSourceMap(
  tableIndex: number,
  method: ArchiveTableSourceMap['method'],
  confidence: 'high' | 'medium',
  headerCells: string[],
  dataRows: Array<{ cells: string[]; lineIndex: number; rawLine: string }>
): ArchiveTableSourceMap {
  return {
    tableIndex,
    headers: headerCells,
    rows: dataRows.map((r) => ({
      cells: r.cells,
      sourceLineIndices: [r.lineIndex],
      sourceExcerpt: r.rawLine.trim(),
    })),
    confidence,
    method,
  };
}

type TableAttemptResult =
  | {
      kind: 'table';
      linesConsumed: number;
      outputLines: string[];
      sourceMap: ArchiveTableSourceMap;
    }
  | { kind: 'ambiguous'; linesConsumed: number; outputLines: string[] }
  | { kind: 'none' };

/**
 * Strictly conservative table detector for plain-text TXT turns.
 * - Preserves existing GFM Markdown tables (with or without outer pipes).
 * - Reconstructs ASCII/Unicode box tables (`+---+` / `┌─┬─┐` / `│ a │ b │`).
 * - Reconstructs pipe, tab, or strictly aligned multi-space tables ONLY when
 *   there are >= 3 consecutive rows with consistent column count >= 2.
 * - Marks inconsistent blocks as `ambiguous` and retains original lines verbatim.
 */
function tryReconstructPlainTextTable(
  lines: string[],
  startIdx: number,
  lineOffset: number,
  nextTableIndex: number
): TableAttemptResult {
  const firstLine = lines[startIdx];
  const firstTrim = firstLine.trim();

  // Never swallow indented or top-level list items into table heuristics
  if (isListMarkerLine(firstTrim)) {
    return { kind: 'none' };
  }

  // Case A: Existing GFM Markdown table — preserve verbatim (supports with or without outer pipes)
  if (isExistingMarkdownTableStart(lines, startIdx)) {
    const headerCells = splitPipeCells(lines[startIdx]);
    const colCount = headerCells.length;
    const rawTableLines = [lines[startIdx], lines[startIdx + 1]];
    const dataRows: Array<{ cells: string[]; lineIndex: number; rawLine: string }> = [];
    let j = startIdx + 2;
    while (j < lines.length) {
      const cur = lines[j].trim();
      if (!cur || !cur.includes('|') || isPipeSeparatorLine(cur)) break;
      const cells = splitPipeCells(cur);
      if (cells.length !== colCount && cells.length < 2) break;
      rawTableLines.push(lines[j]);
      dataRows.push({
        cells: Array.from({ length: colCount }, (_, idx) => cells[idx] ?? ''),
        lineIndex: lineOffset + j,
        rawLine: lines[j],
      });
      j++;
    }
    return {
      kind: 'table',
      linesConsumed: j - startIdx,
      outputLines: rawTableLines,
      sourceMap: buildSourceMap(nextTableIndex, 'markdown', 'high', headerCells, dataRows),
    };
  }

  // Case A2: ASCII / Unicode box-drawing table (`+---+` / `┌───┬───┐` / `│ col │ col │`)
  if (isAsciiBoxBorderLine(firstTrim) || isUnicodeBoxDataRow(firstTrim)) {
    let j = startIdx;
    const blockLines: string[] = [];
    const dataEntries: Array<{ cells: string[]; lineIndex: number; rawLine: string }> = [];
    let sawBorder = false;

    while (j < lines.length) {
      const curTrim = lines[j].trim();
      if (!curTrim) break;
      if (isAsciiBoxBorderLine(curTrim)) {
        sawBorder = true;
        blockLines.push(lines[j]);
        j++;
        continue;
      }
      if (isAnyBoxTableDataRow(curTrim)) {
        blockLines.push(lines[j]);
        dataEntries.push({
          cells: splitBoxCells(lines[j]),
          lineIndex: lineOffset + j,
          rawLine: lines[j],
        });
        j++;
        continue;
      }
      break;
    }

    if (dataEntries.length >= 2 && (sawBorder || isUnicodeBoxDataRow(firstTrim))) {
      const colCounts = dataEntries.map((r) => r.cells.length);
      const allSameCount = colCounts.every((c) => c === colCounts[0] && c >= 2);
      if (allSameCount) {
        const headerRow = dataEntries[0];
        const bodyRows = dataEntries.slice(1);
        return {
          kind: 'table',
          linesConsumed: blockLines.length,
          outputLines: formatAsMarkdownTable(dataEntries.map((e) => e.cells)),
          sourceMap: buildSourceMap(
            nextTableIndex,
            'ascii_box',
            'high',
            headerRow.cells,
            bodyRows
          ),
        };
      }
      return {
        kind: 'ambiguous',
        linesConsumed: blockLines.length,
        outputLines: blockLines,
      };
    }
  }

  // Case B: Consistent pipe-delimited block without separator row
  if (firstTrim.includes('|') && !firstTrim.startsWith('> ')) {
    let j = startIdx;
    const blockLines: string[] = [];
    const dataEntries: Array<{ cells: string[]; lineIndex: number; rawLine: string }> = [];
    while (j < lines.length) {
      const curTrim = lines[j].trim();
      if (!curTrim || !curTrim.includes('|') || curTrim.startsWith('> ')) break;
      blockLines.push(lines[j]);
      dataEntries.push({
        cells: splitPipeCells(lines[j]),
        lineIndex: lineOffset + j,
        rawLine: lines[j],
      });
      j++;
    }
    if (blockLines.length >= 2) {
      const colCounts = dataEntries.map((r) => r.cells.length);
      const allSameCount = colCounts.every((c) => c === colCounts[0] && c >= 2);
      if (blockLines.length >= 3 && allSameCount) {
        return {
          kind: 'table',
          linesConsumed: blockLines.length,
          outputLines: formatAsMarkdownTable(dataEntries.map((r) => r.cells)),
          sourceMap: buildSourceMap(
            nextTableIndex,
            'pipe',
            'high',
            dataEntries[0].cells,
            dataEntries.slice(1)
          ),
        };
      }
      return {
        kind: 'ambiguous',
        linesConsumed: blockLines.length,
        outputLines: blockLines,
      };
    }
  }

  // Case C: Consistent tab-delimited block (skip leading-tab-only list or code lines)
  if (firstLine.includes('\t') && !/^\t+\S[^ \t]*$/.test(firstLine)) {
    let j = startIdx;
    const blockLines: string[] = [];
    while (j < lines.length) {
      const cur = lines[j];
      const curTrim = cur.trim();
      if (!curTrim || !cur.includes('\t') || isListMarkerLine(curTrim)) break;
      blockLines.push(cur);
      j++;
    }
    if (blockLines.length >= 2) {
      const dataEntries = blockLines.map((l, idx) => ({
        cells: l.split('\t').map((c) => c.trim()),
        lineIndex: lineOffset + startIdx + idx,
        rawLine: l,
      }));
      const colCounts = dataEntries.map((r) => r.cells.length);
      const hasMultipleCols = colCounts.every((c) => c >= 2);
      const allSameCount = hasMultipleCols && colCounts.every((c) => c === colCounts[0]);
      const looksLikeIndentedCode = blockLines.every(
        (l) => /^\t+/.test(l) && l.trim().split('\t').length === 1
      );
      if (!looksLikeIndentedCode) {
        if (blockLines.length >= 3 && allSameCount) {
          return {
            kind: 'table',
            linesConsumed: blockLines.length,
            outputLines: formatAsMarkdownTable(dataEntries.map((r) => r.cells)),
            sourceMap: buildSourceMap(
              nextTableIndex,
              'tab',
              'high',
              dataEntries[0].cells,
              dataEntries.slice(1)
            ),
          };
        }
        return {
          kind: 'ambiguous',
          linesConsumed: blockLines.length,
          outputLines: blockLines,
        };
      }
    }
  }

  // Case D: Strictly aligned multi-space columns (>= 3 rows, exact col count, aligned offsets)
  const firstParsed = splitMultiSpaceAlignedLine(firstLine);
  if (firstParsed) {
    let j = startIdx;
    const blockLines: string[] = [];
    const parsedRows: Array<{
      cells: string[];
      offsets: number[];
      lineIndex: number;
      rawLine: string;
    }> = [];
    while (j < lines.length) {
      const cur = lines[j];
      if (!cur.trim()) break;
      const p = splitMultiSpaceAlignedLine(cur);
      if (!p) break;
      blockLines.push(cur);
      parsedRows.push({ ...p, lineIndex: lineOffset + j, rawLine: cur });
      j++;
    }
    if (blockLines.length >= 2) {
      const targetCols = parsedRows[0].cells.length;
      const allSameCount = parsedRows.every(
        (r) => r.cells.length === targetCols && targetCols >= 2
      );
      const offsetsConsistent =
        allSameCount &&
        Array.from({ length: targetCols - 1 }, (_, idx) => idx + 1).every((colIdx) => {
          const vals = parsedRows.map((r) => r.offsets[colIdx]);
          return Math.max(...vals) - Math.min(...vals) <= 2;
        });
      const flatCells = parsedRows.flatMap((r) => r.cells);
      const avgCellLen =
        flatCells.reduce((acc, c) => acc + c.length, 0) / Math.max(1, flatCells.length);
      const looksLikeProse =
        avgCellLen > 45 ||
        parsedRows.some((r) => r.cells.some((c) => /[。！？]$/.test(c)));

      if (blockLines.length >= 3 && allSameCount && offsetsConsistent && !looksLikeProse) {
        return {
          kind: 'table',
          linesConsumed: blockLines.length,
          outputLines: formatAsMarkdownTable(parsedRows.map((r) => r.cells)),
          sourceMap: buildSourceMap(
            nextTableIndex,
            'aligned_columns',
            'medium',
            parsedRows[0].cells,
            parsedRows.slice(1).map((r) => ({
              cells: r.cells,
              lineIndex: r.lineIndex,
              rawLine: r.rawLine,
            }))
          ),
        };
      }
      return {
        kind: 'ambiguous',
        linesConsumed: blockLines.length,
        outputLines: blockLines,
      };
    }
  }

  return { kind: 'none' };
}

/**
 * Counts existing Markdown structural blocks and collects source maps for existing
 * Markdown tables without rewriting a single word.
 */
function inspectStructuredMarkdownBlocks(content: string): {
  stats: FormatBlockStats;
  tableSourceMaps: ArchiveTableSourceMap[];
} {
  const normalized = (content ?? '').replace(/\r\n/g, '\n');
  let headingsCount = 0;
  let listsCount = 0;
  let quotesCount = 0;
  let tablesCount = 0;
  let codeBlocksCount = 0;
  const tableSourceMaps: ArchiveTableSourceMap[] = [];

  const segments = normalized.split(/(```[\s\S]*?```)/g);
  let globalLineOffset = 0;

  for (const seg of segments) {
    if (!seg) continue;
    const segLineCount = seg.split('\n').length - 1;
    if (seg.startsWith('```') && seg.endsWith('```')) {
      codeBlocksCount += 1;
      globalLineOffset += segLineCount;
      continue;
    }
    const lines = seg.split('\n');
    let i = 0;
    let inBullet = false;
    let inOrdered = false;
    let inQuote = false;
    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (!trimmed) {
        inBullet = false;
        inOrdered = false;
        inQuote = false;
        i += 1;
        continue;
      }
      if (isExistingMarkdownTableStart(lines, i)) {
        const headerCells = splitPipeCells(lines[i]);
        const colCount = headerCells.length;
        const dataRows: Array<{ cells: string[]; lineIndex: number; rawLine: string }> = [];
        tablesCount += 1;
        inBullet = false;
        inOrdered = false;
        inQuote = false;
        i += 2;
        while (
          i < lines.length &&
          lines[i].trim() &&
          lines[i].trim().includes('|') &&
          !isPipeSeparatorLine(lines[i].trim())
        ) {
          const cells = splitPipeCells(lines[i]);
          dataRows.push({
            cells: Array.from({ length: colCount }, (_, idx) => cells[idx] ?? ''),
            lineIndex: globalLineOffset + i,
            rawLine: lines[i],
          });
          i += 1;
        }
        tableSourceMaps.push(
          buildSourceMap(
            tableSourceMaps.length,
            'markdown',
            'high',
            headerCells,
            dataRows
          )
        );
        continue;
      }
      if (EXISTING_HEADING_RE.test(trimmed)) {
        headingsCount += 1;
        inBullet = false;
        inOrdered = false;
        inQuote = false;
      } else if (/^[-*•]\s+/.test(trimmed)) {
        if (!inBullet) listsCount += 1;
        inBullet = true;
        inOrdered = false;
        inQuote = false;
      } else if (/^\d+[.)]\s+/.test(trimmed)) {
        if (!inOrdered) listsCount += 1;
        inOrdered = true;
        inBullet = false;
        inQuote = false;
      } else if (trimmed.startsWith('> ')) {
        if (!inQuote) quotesCount += 1;
        inQuote = true;
        inBullet = false;
        inOrdered = false;
      } else {
        inBullet = false;
        inOrdered = false;
        inQuote = false;
      }
      i += 1;
    }
    globalLineOffset += segLineCount;
  }

  return {
    stats: {
      headingsCount,
      listsCount,
      quotesCount,
      tablesCount,
      codeBlocksCount,
      ambiguousParagraphsPreserved: 0,
      ambiguousTablesPreserved: 0,
    },
    tableSourceMaps,
  };
}

/**
 * Conservatively recovers formatting clues from plain-text TXT turns.
 * - Never summarizes, deletes, reorders, or paraphrases words.
 * - Preserves leading indentation for nested bullet & ordered lists.
 * - Never touches text inside existing ``` code fences.
 * - Keeps ambiguous lines and ambiguous table-like blocks as ordinary text.
 */
export function conservativelyFormatPlainText(rawContent: string): {
  formatted: string;
  stats: FormatBlockStats;
  tableSourceMaps: ArchiveTableSourceMap[];
} {
  const normalized = (rawContent ?? '').replace(/\r\n/g, '\n');
  if (!normalized.trim()) {
    return {
      formatted: normalized,
      stats: {
        headingsCount: 0,
        listsCount: 0,
        quotesCount: 0,
        tablesCount: 0,
        codeBlocksCount: 0,
        ambiguousParagraphsPreserved: 0,
        ambiguousTablesPreserved: 0,
      },
      tableSourceMaps: [],
    };
  }

  const stats: FormatBlockStats = {
    headingsCount: 0,
    listsCount: 0,
    quotesCount: 0,
    tablesCount: 0,
    codeBlocksCount: 0,
    ambiguousParagraphsPreserved: 0,
    ambiguousTablesPreserved: 0,
  };
  const tableSourceMaps: ArchiveTableSourceMap[] = [];

  // Preserve fenced code blocks untouched
  const segments = normalized.split(/(```[\s\S]*?```)/g);
  const outSegments: string[] = [];
  let globalLineOffset = 0;

  for (const seg of segments) {
    if (!seg) continue;
    const segLineCount = seg.split('\n').length - 1;
    if (seg.startsWith('```') && seg.endsWith('```')) {
      stats.codeBlocksCount += 1;
      outSegments.push(seg);
      globalLineOffset += segLineCount;
      continue;
    }

    const lines = seg.split('\n');
    const outLines: string[] = [];
    let i = 0;
    let inBulletRun = false;
    let inOrderedRun = false;
    let inQuoteRun = false;

    const findNextNonEmpty = (fromIdx: number): string | undefined => {
      for (let j = fromIdx; j < lines.length; j++) {
        if (lines[j].trim().length > 0) return lines[j];
      }
      return undefined;
    };

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();
      const leadingIndent = extractNormalizedIndent(line);

      if (!trimmed) {
        outLines.push('');
        inBulletRun = false;
        inOrderedRun = false;
        inQuoteRun = false;
        i += 1;
        continue;
      }

      // 1. Existing Markdown heading — preserve as-is
      if (EXISTING_HEADING_RE.test(trimmed)) {
        stats.headingsCount += 1;
        outLines.push(trimmed);
        inBulletRun = false;
        inOrderedRun = false;
        inQuoteRun = false;
        i += 1;
        continue;
      }

      // 2. Unfenced multi-line code block (requires >= 2 strongly code-like lines)
      if (isStronglyCodeLikeLine(line)) {
        let j = i;
        let codeLineCount = 0;
        const blockLines: string[] = [];
        while (j < lines.length) {
          const cur = lines[j];
          const curTrim = cur.trim();
          if (!curTrim) {
            if (j + 1 < lines.length && isStronglyCodeLikeLine(lines[j + 1])) {
              blockLines.push('');
              j += 1;
              continue;
            }
            break;
          }
          if (isStronglyCodeLikeLine(cur)) {
            blockLines.push(cur);
            codeLineCount += 1;
            j += 1;
          } else {
            break;
          }
        }
        if (codeLineCount >= 2) {
          stats.codeBlocksCount += 1;
          outLines.push('```');
          outLines.push(...blockLines);
          outLines.push('```');
          inBulletRun = false;
          inOrderedRun = false;
          inQuoteRun = false;
          i = j;
          continue;
        }
      }

      // 2.5 Conservative table detection (runs before quote check so `| a | b |` isn't treated as a quote)
      const tableAttempt = tryReconstructPlainTextTable(
        lines,
        i,
        globalLineOffset,
        tableSourceMaps.length
      );
      if (tableAttempt.kind === 'table') {
        stats.tablesCount += 1;
        tableSourceMaps.push(tableAttempt.sourceMap);
        outLines.push(...tableAttempt.outputLines);
        inBulletRun = false;
        inOrderedRun = false;
        inQuoteRun = false;
        i += tableAttempt.linesConsumed;
        continue;
      }
      if (tableAttempt.kind === 'ambiguous') {
        stats.ambiguousTablesPreserved += 1;
        outLines.push(...tableAttempt.outputLines);
        inBulletRun = false;
        inOrderedRun = false;
        inQuoteRun = false;
        i += tableAttempt.linesConsumed;
        continue;
      }

      // 3. Obvious quote line
      const quoteMatch = trimmed.match(QUOTE_MARKER_RE);
      if (quoteMatch) {
        const quoteBody = quoteMatch[3];
        if (!inQuoteRun) stats.quotesCount += 1;
        outLines.push(`> ${quoteBody}`);
        inQuoteRun = true;
        inBulletRun = false;
        inOrderedRun = false;
        i += 1;
        continue;
      }

      // 4. Obvious bullet list line (preserves leading indentation for nested lists!)
      const bulletMatch = trimmed.match(BULLET_MARKER_RE);
      const cjkBulletMatch = !bulletMatch
        ? trimmed.match(CJK_MIDDOT_BULLET_RE)
        : null;
      if (bulletMatch || cjkBulletMatch) {
        const body = bulletMatch ? bulletMatch[2] : cjkBulletMatch![2];
        if (!inBulletRun && leadingIndent.length === 0) {
          stats.listsCount += 1;
        } else if (!inBulletRun && !inOrderedRun) {
          stats.listsCount += 1;
        }
        outLines.push(`${leadingIndent}- ${body}`);
        inBulletRun = true;
        inOrderedRun = false;
        inQuoteRun = false;
        i += 1;
        continue;
      }

      // 5. Obvious numbered list line (preserves leading indentation for nested lists!)
      const ordMatch = trimmed.match(ORDERED_MARKER_RE);
      const parenOrdMatch = !ordMatch
        ? trimmed.match(PAREN_ORDERED_MARKER_RE)
        : null;
      if (ordMatch || parenOrdMatch) {
        const num = normalizeDigits((ordMatch ?? parenOrdMatch)![1]);
        const body = ordMatch ? ordMatch[3] : parenOrdMatch![2];
        if (body.trim().length > 0) {
          if (!inOrderedRun && leadingIndent.length === 0) {
            stats.listsCount += 1;
          } else if (!inOrderedRun && !inBulletRun) {
            stats.listsCount += 1;
          }
          outLines.push(`${leadingIndent}${num}. ${body}`);
          inOrderedRun = true;
          inBulletRun = false;
          inQuoteRun = false;
          i += 1;
          continue;
        }
      }

      // 6. Conservative heading detection
      const prevBlankOrStart = i === 0 || lines[i - 1].trim() === '';
      const nextLine = i + 1 < lines.length ? lines[i + 1] : undefined;
      const nextNonEmpty = findNextNonEmpty(i + 1);
      if (isLikelyPlainTextHeading(line, prevBlankOrStart, nextLine, nextNonEmpty)) {
        stats.headingsCount += 1;
        outLines.push(`### ${trimmed}`);
        inBulletRun = false;
        inOrderedRun = false;
        inQuoteRun = false;
        i += 1;
        continue;
      }

      // 7. Ambiguous short standalone line? Keep as ordinary paragraph and record uncertainty
      if (
        prevBlankOrStart &&
        leadingIndent.length === 0 &&
        trimmed.length >= 2 &&
        trimmed.length <= 36 &&
        !SENTENCE_END_RE.test(trimmed) &&
        !GREETING_OR_SHORT_REPLY_RE.test(trimmed) &&
        nextNonEmpty !== undefined
      ) {
        stats.ambiguousParagraphsPreserved += 1;
      }

      // Preserve ordinary line verbatim
      outLines.push(line);
      inBulletRun = false;
      inOrderedRun = false;
      inQuoteRun = false;
      i += 1;
    }

    outSegments.push(outLines.join('\n'));
    globalLineOffset += segLineCount;
  }

  return {
    formatted: outSegments.join(''),
    stats,
    tableSourceMaps,
  };
}

/**
 * Strips structural formatting markers purely to verify that beautification
 * preserved every original word/character in exact order (lossless audit helper).
 */
export function stripFormattingMarkersForAudit(text: string): string {
  return (text ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      if (t === '```' || /^```[a-zA-Z0-9_+-]*$/.test(t)) return false;
      if (isPipeSeparatorLine(t)) return false;
      if (isAsciiBoxBorderLine(t)) return false;
      return true;
    })
    .map((line) => {
      let cleaned = line.trim();
      cleaned = cleaned.replace(/^#{1,6}\s+/, '');
      cleaned = cleaned.replace(/^>\s+/, '');
      cleaned = cleaned.replace(/^[｜]\s*/, '');
      cleaned = cleaned.replace(/^([•・–▪◦●]|[-*])\s+/, '');
      cleaned = cleaned.replace(/^・([^\s・])/, '$1');
      cleaned = cleaned.replace(/^\(([0-9０-９]{1,3})\)\s+/, '');
      cleaned = cleaned.replace(/^([0-9０-９]{1,3})([.)、．])\s*/, '');
      // Strip table cell separators/pipes/box-drawing walls purely for wording-preservation comparison
      cleaned = cleaned.replace(/\\\|/g, ' ').replace(/[|\t│║]/g, ' ');
      return cleaned.trim();
    })
    .filter(Boolean)
    .join('\n')
    .replace(/\s+/g, ' ')
    .trim();
}

export function verifyWordingPreserved(
  originalText: string,
  beautifiedText: string
): boolean {
  return (
    stripFormattingMarkersForAudit(originalText) ===
    stripFormattingMarkersForAudit(beautifiedText)
  );
}

function buildDeterministicWordingAudit(
  originalText: string,
  beautifiedText: string
): ArchiveWordingAudit {
  const a = stripFormattingMarkersForAudit(originalText);
  const b = stripFormattingMarkersForAudit(beautifiedText);
  if (a === b) {
    return { preserved: true, similarity: 1 };
  }
  const maxLen = Math.max(a.length, b.length, 1);
  let matches = 0;
  const freqA = new Map<string, number>();
  for (const ch of a) freqA.set(ch, (freqA.get(ch) ?? 0) + 1);
  for (const ch of b) {
    const count = freqA.get(ch) ?? 0;
    if (count > 0) {
      matches += 1;
      freqA.set(ch, count - 1);
    }
  }
  const similarity = Number((matches / maxLen).toFixed(3));
  return {
    preserved: false,
    similarity,
    note: 'Detected formatting normalization difference from source text.',
  };
}

/**
 * Checks whether an ArchiveRecord carries reliable structured source data
 * (JSON export, structured turn arrays, or raw_json conversation payload).
 */
function detectProvenance(
  record: ArchiveRecord,
  detectedFormat: 'json' | 'txt' | 'seed',
  wasDecodedJsonBlob: boolean
): BeautifyProvenance {
  if (detectedFormat === 'json' || record.originalFormat === 'json' || wasDecodedJsonBlob) {
    return 'structured_source';
  }
  if (record.raw_json && typeof record.raw_json === 'object') {
    const raw = record.raw_json;
    if (
      raw.mapping ||
      Array.isArray(raw.messages) ||
      Array.isArray(raw.chat_messages) ||
      Array.isArray(raw.conversation) ||
      Array.isArray(raw.turns) ||
      Array.isArray(raw.contents) ||
      Array.isArray(raw.history) ||
      Array.isArray(raw.dialogue) ||
      Array.isArray(raw.entries) ||
      Array.isArray(raw.records)
    ) {
      return 'structured_source';
    }
  }
  return 'reconstructed_plaintext';
}

/**
 * Attempts to recover structured turns directly from `record.raw_json` if
 * `displayMessages` only has a single raw JSON string blob.
 */
function tryRecoverFromRawJson(
  record: ArchiveRecord,
  sourceMessages: ArchiveMessage[],
  defaults?: { userLabel?: string; assistantLabel?: string }
) {
  if (sourceMessages.length !== 1 || !record.raw_json) return null;
  const raw = record.raw_json as Record<string, unknown>;
  const dataObj =
    raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data)
      ? (raw.data as Record<string, unknown>)
      : null;
  const candidate =
    raw.messages ??
    raw.turns ??
    raw.chat_messages ??
    raw.conversation ??
    raw.history ??
    raw.dialogue ??
    raw.entries ??
    raw.records ??
    dataObj?.messages;
  if (!Array.isArray(candidate) || candidate.length < 2) return null;
  const parsed = parseTurnArray(candidate, sourceMessages[0].timestamp, defaults);
  if (!parsed || parsed.length < 2) return null;
  return parsed.map((turn, idx) => ({
    key: `${sourceMessages[0].id}__rawjson_${idx}`,
    sourceMessageId: sourceMessages[0].id,
    isPrimaryTurnForSource: idx === 0,
    turnNumber: idx + 1,
    role: turn.role,
    speakerName:
      turn.speakerName ??
      (turn.role === 'user'
        ? defaults?.userLabel ?? 'User'
        : defaults?.assistantLabel ?? 'Assistant'),
    modelName: turn.modelName,
    timestamp: turn.timestamp ?? sourceMessages[0].timestamp + idx * 1000,
    content: turn.content,
    attachmentNames: idx === 0 ? sourceMessages[0].attachmentNames : undefined,
  }));
}

/**
 * Non-destructive, 100% local & deterministic Conversation Beautifier.
 * Never mutates the input record, never calls external AI APIs,
 * and never alters rawMessages, editedMessages, raw_json, IDs, folders, tags, or permissions.
 */
export function beautifyArchiveRecord(
  record: ArchiveRecord,
  options?: {
    sourceVersion?: 'raw' | 'edited';
    userLabel?: string;
    assistantLabel?: string;
    systemLabel?: string;
  }
): ArchiveBeautifiedData {
  const useEdited =
    options?.sourceVersion === 'edited'
      ? Boolean(record.editedMessages)
      : options?.sourceVersion === 'raw'
        ? false
        : Boolean(record.editedMessages);

  const sourceVersionUsed: 'raw' | 'edited' = useEdited ? 'edited' : 'raw';
  const sourceMessages = useEdited
    ? record.editedMessages ?? record.rawMessages
    : record.rawMessages;

  const userLabel = options?.userLabel ?? 'User';
  const assistantLabel =
    options?.assistantLabel ?? record.providerMeta?.providerName ?? 'Assistant';
  const systemLabel = options?.systemLabel ?? 'System';

  const resolved = resolveReadableArchiveTranscript(record, sourceMessages, {
    userLabel,
    assistantLabel,
    systemLabel,
  });

  const recoveredFromRawJson = tryRecoverFromRawJson(record, sourceMessages, {
    userLabel,
    assistantLabel,
  });

  const baseTurns =
    recoveredFromRawJson && resolved.turns.length <= 1
      ? recoveredFromRawJson
      : resolved.turns;

  const provenance = detectProvenance(
    record,
    resolved.detectedFormat,
    Boolean(recoveredFromRawJson) ||
      (resolved.wasDecodedAtRender && resolved.detectedFormat === 'json')
  );

  const totalStats: ArchiveBeautifiedStats = {
    turnCount: baseTurns.length,
    headingsCount: 0,
    listsCount: 0,
    quotesCount: 0,
    tablesCount: 0,
    codeBlocksCount: 0,
    ambiguousParagraphsPreserved: 0,
    ambiguousTablesPreserved: 0,
  };

  let hasUncertainFormatting = false;

  const turns: ArchiveBeautifiedTurn[] = baseTurns.map((turn, idx) => {
    if (provenance === 'structured_source') {
      // Preserve structured source content verbatim; decode literal escaped \n / \r\n / \t outside code fences
      const preservedContent = /\\r?\\n/.test(turn.content)
        ? unescapeLiteralNewlines(turn.content)
        : turn.content.replace(/\r\n/g, '\n');

      const { stats: st, tableSourceMaps } =
        inspectStructuredMarkdownBlocks(preservedContent);
      totalStats.headingsCount += st.headingsCount;
      totalStats.listsCount += st.listsCount;
      totalStats.quotesCount += st.quotesCount;
      totalStats.tablesCount += st.tablesCount;
      totalStats.codeBlocksCount += st.codeBlocksCount;

      return {
        key: turn.key || `${turn.sourceMessageId}__b_${idx}`,
        sourceMessageId: turn.sourceMessageId,
        isPrimaryTurnForSource: turn.isPrimaryTurnForSource,
        turnNumber: idx + 1,
        role: turn.role,
        speakerName: turn.speakerName,
        modelName: turn.modelName,
        timestamp: turn.timestamp,
        content: preservedContent,
        attachmentNames: turn.attachmentNames,
        recoveredHeadingCount: st.headingsCount,
        recoveredListCount: st.listsCount,
        recoveredQuoteCount: st.quotesCount,
        recoveredTableCount: st.tablesCount,
        recoveredCodeCount: st.codeBlocksCount,
        ambiguousParagraphCount: 0,
        ambiguousTableCount: 0,
        tableSourceMaps: tableSourceMaps.length > 0 ? tableSourceMaps : undefined,
        wordingAudit: { preserved: true, similarity: 1 },
        isUncertain: false,
      };
    }

    // Reconstructed plain-text path (TXT imports): conservative, zero-loss formatting recovery
    const { formatted, stats, tableSourceMaps } = conservativelyFormatPlainText(
      turn.content
    );
    const hasMultiLines = turn.content.replace(/\r\n/g, '\n').split('\n').length >= 4;
    const noHintsFound =
      stats.headingsCount === 0 &&
      stats.listsCount === 0 &&
      stats.quotesCount === 0 &&
      stats.tablesCount === 0 &&
      stats.codeBlocksCount === 0;
    const hasMediumConfidenceTable = tableSourceMaps.some(
      (m) => m.confidence === 'medium'
    );
    const isTurnUncertain =
      stats.ambiguousParagraphsPreserved > 0 ||
      stats.ambiguousTablesPreserved > 0 ||
      hasMediumConfidenceTable ||
      (hasMultiLines && noHintsFound);

    if (isTurnUncertain) {
      hasUncertainFormatting = true;
    }

    totalStats.headingsCount += stats.headingsCount;
    totalStats.listsCount += stats.listsCount;
    totalStats.quotesCount += stats.quotesCount;
    totalStats.tablesCount += stats.tablesCount;
    totalStats.codeBlocksCount += stats.codeBlocksCount;
    totalStats.ambiguousParagraphsPreserved += stats.ambiguousParagraphsPreserved;
    totalStats.ambiguousTablesPreserved += stats.ambiguousTablesPreserved;

    return {
      key: turn.key || `${turn.sourceMessageId}__b_${idx}`,
      sourceMessageId: turn.sourceMessageId,
      isPrimaryTurnForSource: turn.isPrimaryTurnForSource,
      turnNumber: idx + 1,
      role: turn.role,
      speakerName: turn.speakerName,
      modelName: turn.modelName,
      timestamp: turn.timestamp,
      content: formatted,
      attachmentNames: turn.attachmentNames,
      recoveredHeadingCount: stats.headingsCount,
      recoveredListCount: stats.listsCount,
      recoveredQuoteCount: stats.quotesCount,
      recoveredTableCount: stats.tablesCount,
      recoveredCodeCount: stats.codeBlocksCount,
      ambiguousParagraphCount: stats.ambiguousParagraphsPreserved,
      ambiguousTableCount: stats.ambiguousTablesPreserved,
      tableSourceMaps: tableSourceMaps.length > 0 ? tableSourceMaps : undefined,
      wordingAudit: buildDeterministicWordingAudit(turn.content, formatted),
      isUncertain: isTurnUncertain,
    };
  });

  return {
    version: 1,
    createdAt: Date.now(),
    mode: 'deterministic',
    provenance,
    sourceFormat: recoveredFromRawJson ? 'json' : resolved.detectedFormat,
    sourceVersionUsed,
    hasUncertainFormatting,
    stats: totalStats,
    turns,
  };
}
