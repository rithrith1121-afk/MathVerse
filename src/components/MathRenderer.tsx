import React, { useEffect, useRef, memo, useMemo } from 'react';
import katex from 'katex';

// ─── Text Normalizer ────────────────────────────────────────────────────────────
export function cleanResponseText(text: string): string {
  if (!text) return '';

  let cleaned = text;

  // Extract LaTeX from pre-rendered KaTeX/MathML annotation tags (display blocks)
  cleaned = cleaned.replace(
    /<div[^>]*class=["']math-block-container[^>]*>[\s\S]*?<annotation\s+encoding=["']application\/x-tex["']\s*>([\s\S]*?)<\/annotation>[\s\S]*?<\/div>/gi,
    (_, math) => `\n$$\n${math}\n$$\n`
  );
  cleaned = cleaned.replace(
    /<span[^>]*class=["']math-display-container[^>]*>[\s\S]*?<annotation\s+encoding=["']application\/x-tex["']\s*>([\s\S]*?)<\/annotation>[\s\S]*?<\/span>/gi,
    (_, math) => `\n$$\n${math}\n$$\n`
  );
  cleaned = cleaned.replace(
    /<span[^>]*class=["']katex-display["'][^>]*>[\s\S]*?<annotation\s+encoding=["']application\/x-tex["']\s*>([\s\S]*?)<\/annotation>[\s\S]*?<\/span>/gi,
    (_, math) => `\n$$\n${math}\n$$\n`
  );

  // Extract LaTeX from inline KaTeX annotations
  cleaned = cleaned.replace(
    /<span[^>]*class=["']math-inline-container[^>]*>[\s\S]*?<annotation\s+encoding=["']application\/x-tex["']\s*>([\s\S]*?)<\/annotation>[\s\S]*?<\/span>/gi,
    (_, math) => `$${math}$`
  );
  cleaned = cleaned.replace(
    /<span[^>]*class=["']katex["'][^>]*>[\s\S]*?<annotation\s+encoding=["']application\/x-tex["']\s*>([\s\S]*?)<\/annotation>[\s\S]*?<\/span>/gi,
    (_, math) => `$${math}$`
  );
  cleaned = cleaned.replace(
    /<annotation\s+encoding=["']application\/x-tex["']\s*>([\s\S]*?)<\/annotation>/gi,
    (_, math) => `$${math}$`
  );

  // Remove MathML
  cleaned = cleaned.replace(/<math[^>]*>[\s\S]*?<\/math>/gi, '');
  // Strip remaining HTML tags — only real tag names, so inequalities such as
  // "x < 6 and x^2 > 16" are never mistaken for a tag and deleted.
  cleaned = cleaned.replace(
    /<\/?(?:div|span|p|br|hr|strong|em|b|i|u|code|pre|sup|sub|h[1-6]|ul|ol|li|table|thead|tbody|tr|th|td|semantics|mrow|mi|mo|mn|msup|msub|mfrac|annotation|svg|path|line|font|center|small|big)\b[^<>]*\/?>/gi,
    ''
  );

  // Decode HTML entities
  cleaned = cleaned
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');

  return cleaned;
}

export function repairWordJoins(text: string): string {
  // Just an alias to keep the rest of the code from breaking immediately,
  // we will replace its usage entirely.
  return text;
}

export function convertProgrammingSyntaxToMath(text: string): string {
  if (!text) return '';
  // Split on existing math blocks so we don't break formulas
  const parts = text.split(/(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\$[^$\n]+\$|\\\([\s\S]*?\\\))/);
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.startsWith('$') || part.startsWith('\\(') || part.startsWith('\\[')) {
      // Inside math block: convert programming operators like <=, >=, !=, sqrt(x)
      parts[i] = part
        .replace(/<=/g, ' \\leq ')
        .replace(/>=/g, ' \\geq ')
        .replace(/!=/g, ' \\neq ')
        .replace(/(?<!\\)sqrt\(([^)]+)\)/g, '\\sqrt{$1}');
    } else {
      // In plain text: strip stray unmatched $, convert raw sqrt(...), and render bare LaTeX symbols
      parts[i] = part
        .replace(/(\\[a-zA-Z]+)\$/g, '$1')
        .replace(/\$(?=[0-9a-zA-Z\\])/g, '')
        .replace(/(?<!\\)sqrt\(([^)]+)\)/g, '$\\sqrt{$1}$')
        .replace(/(?<![<=>])<=(?![=>])/g, '≤')
        .replace(/(?<![<=>])>=(?![=>])/g, '≥')
        .replace(/(?<![!=])!=(?!=)/g, '≠')
        .replace(/\\lambda\b/g, 'λ')
        .replace(/\\alpha\b/g, 'α')
        .replace(/\\beta\b/g, 'β')
        .replace(/\\gamma\b/g, 'γ')
        .replace(/\\theta\b/g, 'θ')
        .replace(/\\pi\b/g, 'π')
        .replace(/\\sigma\b/g, 'σ')
        .replace(/\\mu\b/g, 'μ')
        .replace(/\\omega\b/g, 'ω')
        .replace(/\\Delta\b/g, 'Δ')
        .replace(/\\Sigma\b/g, 'Σ')
        .replace(/\\infty\b/g, '∞')
        .replace(/\\pm\b/g, '±')
        .replace(/\\times\b/g, '×')
        .replace(/\\cdot\b/g, '·')
        .replace(/\\approx\b/g, '≈')
        .replace(/\\equiv\b/g, '≡')
        .replace(/\\(?:to|rightarrow)\b/g, '→')
        .replace(/\\Rightarrow\b/g, '⇒');
    }
  }
  return parts.join('');
}

export function applyTextFormattingRules(text: string): string {
  if (!text) return '';
  let processed = text;

  // 1. De-merge English Words (order matters for overlapping replacements)
  const wordSplits: [string, string][] = [
    ['Findtheeigenvaluesofthematrix', 'Find the eigenvalues of the matrix'],
    ['Thecharacteristicequation', 'The characteristic equation'],
    ['characteristicequation', 'Characteristic Equation'],
    ['identitymatrix', 'Identity Matrix'],
    ['eigenvaluematrix', 'Eigenvalue Matrix'],
    ['Findthe', 'Find the'],
    ['ofthematrix', 'of the matrix'],
    ['eigenvaluesof', 'eigenvalues of'],
    ['theeigenvalues', 'the eigenvalues']
  ];
  for (const [key, value] of wordSplits) {
    processed = processed.replace(new RegExp(key, 'gi'), value);
  }

  // 2. Format Variables vertically if formatted as variable list
  if (processed.includes(':') && processed.includes(',') && processed.split(',').length > 1) {
    const parts = processed.split(',');
    const allHaveColons = parts.every(p => p.includes(':'));
    if (allHaveColons) {
      let result = 'Variables\n';
      parts.forEach(p => {
        let [vars, desc] = p.split(':');
        desc = desc.trim();
        // Capitalize the first letter of the description
        desc = desc.charAt(0).toUpperCase() + desc.slice(1);
        result += `• ${vars.trim()} → ${desc}\n`;
      });
      return result;
    }
  }

  return processed;
}

// ─── Raw Math Detection ────────────────────────────────────────────────────────
export function isRawMath(text: string): boolean {
  const mathRegex = /\\(lambda|alpha|beta|gamma|delta|theta|pi|phi|psi|omega|sigma|sum|int|lim|frac|sqrt|begin|end|vmatrix|bmatrix|pmatrix|partial|nabla|left|right|infty|le|ge|ne|pm|to|Leftrightarrow|Rightarrow|cdot|times|vec|diff|der)/;
  const commonOperators = /[=\-+*/^_\u222B\u2211\u03BB\u03B1\u03B2\u03B3\u03B4\u03B8\u03C0\u03D5\u03C8\u03C9\u03C3\u2202\u2207\u221A\u2234\u2208\u222A\u2229\u2264\u2265\u2260\u2248\u221E\u2227\u2228\u00AC]/;
  return mathRegex.test(text) || commonOperators.test(text);
}

// ─── Matrix / Determinant Converter ───────────────────────────────────────────
export function convertTextMatricesToLatex(text: string): string {
  const lines = text.split('\n');
  const processedLines: string[] = [];
  let inDet = false;
  let detRows: string[][] = [];
  let inMat = false;
  let matRows: string[][] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    const isDetLine = trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 3 && !trimmed.slice(1, -1).includes('|');
    const isMatLine = trimmed.startsWith('[') && trimmed.endsWith(']') && trimmed.length > 3 && !trimmed.includes(';');

    if (isDetLine) {
      if (inMat) { processedLines.push(flushMatrix(matRows)); inMat = false; matRows = []; }
      inDet = true;
      detRows.push(trimmed.slice(1, -1).trim().split(/\s+/));
    } else if (isMatLine) {
      if (inDet) { processedLines.push(flushDeterminant(detRows)); inDet = false; detRows = []; }
      inMat = true;
      matRows.push(trimmed.slice(1, -1).trim().split(/\s+/));
    } else {
      if (inDet) { processedLines.push(flushDeterminant(detRows)); inDet = false; detRows = []; }
      if (inMat) { processedLines.push(flushMatrix(matRows)); inMat = false; matRows = []; }
      if (trimmed.startsWith('[') && trimmed.endsWith(']') && trimmed.includes(';')) {
        const clean = trimmed.slice(1, -1);
        const rows = clean.split(';').map(r => r.trim().split(/\s+/).join(' & ')).join(' \\\\ ');
        processedLines.push(`$$\\begin{pmatrix} ${rows} \\end{pmatrix}$$`);
      } else {
        processedLines.push(line);
      }
    }
  }

  if (inDet) processedLines.push(flushDeterminant(detRows));
  if (inMat) processedLines.push(flushMatrix(matRows));

  return processedLines.join('\n');
}

function flushDeterminant(rows: string[][]): string {
  return `$$\\begin{vmatrix} ${rows.map(r => r.join(' & ')).join(' \\\\ ')} \\end{vmatrix}$$`;
}

function flushMatrix(rows: string[][]): string {
  return `$$\\begin{pmatrix} ${rows.map(r => r.join(' & ')).join(' \\\\ ')} \\end{pmatrix}$$`;
}

// ─── Delimiter Normalizer ─────────────────────────────────────────────────────
export function normalizeMathDelimiters(text: string): string {
  if (!text) return '';
  let str = text;

  // 1. Convert \[ ... \] display blocks to $$ ... $$
  str = str.replace(/\\\[([\s\S]*?)\\\]/g, (_, math) => `\n$$\n${math.trim()}\n$$\n`);

  // 2. Convert \( ... \) inline math blocks to $ ... $
  str = str.replace(/\\\(([\s\S]*?)\\\)/g, (_, math) => `$${math.trim()}$`);

  // 3. Ensure bare LaTeX environments outside math blocks are wrapped in $$
  const parts = str.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+\$)/);
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i].startsWith('$')) {
      parts[i] = parts[i].replace(
        /(\\begin\{(?:aligned|matrix|pmatrix|bmatrix|vmatrix|Vmatrix|cases|align\*?)\}[\s\S]*?\\end\{(?:aligned|matrix|pmatrix|bmatrix|vmatrix|Vmatrix|cases|align\*?)\})/g,
        (match) => `\n$$\n${match.trim()}\n$$\n`
      );
    }
  }

  return parts.join('');
}

// ─── Auto-wrap Bare LaTeX Commands ────────────────────────────────────────────
export function wrapRawLatexCommands(text: string): string {
  if (!text) return '';

  // First normalize all delimiters so that \(...\) and \[...\] become $ and $$
  const normalized = normalizeMathDelimiters(text);

  // Split by existing math blocks: $$...$$ or $...$
  const parts = normalized.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+\$)/);
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    // If this part is already a math block, NEVER touch it!
    if (part.startsWith('$')) continue;

    let processed = part;

    // 1. Leaked \boxed{...} outside math
    processed = processed.replace(/(?<!\$)\\boxed\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}(?!\$)/g, '$$\\boxed{$1}$$');

    // 2. Leaked standalone \frac{...}{...} or \sqrt{...} outside math
    processed = processed.replace(/(?<!\$)\\frac\{([^{}]+)\}\{([^{}]+)\}(?!\$)/g, '$\\frac{$1}{$2}$');
    processed = processed.replace(/(?<!\$)\\sqrt\{([^{}]+)\}(?!\$)/g, '$\\sqrt{$1}$');

    // 3. Leaked Greek letters or isolated math symbols: e.g. \lambda, \lambda_1, \alpha, \pm, \approx, \infty
    processed = processed.replace(/(?<!\$)\\([a-zA-Z]+(?:_[a-zA-Z0-9]+|\^[a-zA-Z0-9]+)?)(?!\$)/g, (match, cmd) => {
      const knownMathSymbols = /^(lambda|alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega|partial|nabla|infty|pm|mp|times|div|cdot|approx|neq|leq|geq|in|notin|subset|subseteq|cap|cup|forall|exists|to|rightarrow|leftarrow|Rightarrow|Leftarrow|Leftrightarrow)\b/;
      if (knownMathSymbols.test(cmd)) {
        return `$${match}$`;
      }
      return match;
    });

    parts[i] = processed;
  }
  return parts.join('');
}

// ─── Single Math Block (KaTeX) ────────────────────────────────────────────────
interface SingleMathBlockProps {
  math: string;
  displayMode?: boolean;
  className?: string;
}

export const SingleMathBlock = memo<SingleMathBlockProps>(({ math, displayMode = false, className = '' }) => {
  const elementRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!elementRef.current) return;
    try {
      // Clean and sanitize math expression: strip any accidental delimiters or stray dollar signs
      let sanitized = math.trim();
      sanitized = sanitized.replace(/^[$]+|[$]+$/g, '').trim();
      sanitized = sanitized.replace(/^\\\(|\\\)$/g, '').trim();
      sanitized = sanitized.replace(/^\\\[|\\\]$/g, '').trim();
      // Remove any internal stray dollar signs that would break KaTeX parser
      sanitized = sanitized.replace(/\$/g, '');

      katex.render(sanitized, elementRef.current, {
        displayMode,
        throwOnError: false,
        trust: true,
        strict: false,
        // Responsive: allow line breaks inside display math
        ...(displayMode ? { maxSize: Infinity } : {}),
      });

      // Defensive check: if KaTeX produced a .katex-error element, prevent red error highlight
      const errEl = elementRef.current.querySelector('.katex-error');
      if (errEl) {
        (errEl as HTMLElement).style.color = 'inherit';
        (errEl as HTMLElement).title = '';
      }
    } catch (err) {
      if (elementRef.current) elementRef.current.textContent = math;
    }
  }, [math, displayMode]);

  return <span ref={elementRef} className={className} />;
});
SingleMathBlock.displayName = 'SingleMathBlock';

// ─── Rich Text (bold / italic / code) ─────────────────────────────────────────
function renderFormattedText(text: string): React.ReactNode[] {
  const regex = /(\*\*.*?\*\*|\*.*?\*|`.*?`)/g;
  const parts = text.split(regex);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**'))
      return <strong key={index} className="text-cyan-300 font-semibold">{part.slice(2, -2)}</strong>;
    if (part.startsWith('*') && part.endsWith('*'))
      return <em key={index} className="text-purple-300 italic">{part.slice(1, -1)}</em>;
    if (part.startsWith('`') && part.endsWith('`'))
      return <code key={index} className="bg-slate-900/80 border border-slate-700 font-mono text-[0.85em] px-1.5 py-0.5 rounded text-cyan-300">{part.slice(1, -1)}</code>;
    return <span key={index}>{part}</span>;
  });
}

// ─── Markdown Table Helpers (shared with the PDF exporter) ────────────────────
/** Split a markdown table row into cells, ignoring pipes inside $...$ math and escaped \|. */
export function splitTableRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  let inMath = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (!inMath && c === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue; }
    if (c === '$') inMath = !inMath;
    if (c === '|' && !inMath) { cells.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

/** True for a markdown table separator row such as |:---:|---|. */
export function isTableSeparator(line: string): boolean {
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(line.trim());
}

/** True for a line that looks like a markdown table row (starts with | and has 2+ cells). */
export function isTableRow(line: string): boolean {
  const t = line.trim();
  return t.startsWith('|') && t.length > 2 && splitTableRow(t).length >= 2;
}

/**
 * Collect a markdown table starting at `start`. Returns null if the lines there are not a table.
 * A table is a row followed by a separator row, or 2+ consecutive rows without one.
 */
export function readTable(
  lines: string[],
  start: number
): { header: string[] | null; rows: string[][]; end: number } | null {
  if (!isTableRow(lines[start])) return null;
  const hasHeader = start + 1 < lines.length && isTableSeparator(lines[start + 1]);
  let i = hasHeader ? start + 2 : start;
  const rows: string[][] = [];
  while (i < lines.length && (isTableRow(lines[i]) || isTableSeparator(lines[i]))) {
    if (!isTableSeparator(lines[i])) rows.push(splitTableRow(lines[i]));
    i++;
  }
  if (!hasHeader && rows.length < 2) return null;
  return { header: hasHeader ? splitTableRow(lines[start]) : null, rows, end: i - 1 };
}

// ─── Inline content (inline math + bold/italic/code) ─────────────────────────
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  text.split(/(\$[^$\n]+\$)/g).forEach((part, i) => {
    if (!part) return;
    if (part.length > 1 && part.startsWith('$') && part.endsWith('$')) {
      out.push(
        <span key={`${keyPrefix}-m${i}`} className="math-inline-container">
          <SingleMathBlock math={part.slice(1, -1).trim()} displayMode={false} />
        </span>
      );
    } else {
      out.push(<React.Fragment key={`${keyPrefix}-t${i}`}>{renderFormattedText(part)}</React.Fragment>);
    }
  });
  return out;
}

const TRUE_CELL = /^(T|True)$/;
const FALSE_CELL = /^(F|False)$/;

function cellTone(cell: string): string {
  if (TRUE_CELL.test(cell)) return 'text-emerald-300 font-semibold';
  if (FALSE_CELL.test(cell)) return 'text-rose-300 font-semibold';
  return 'text-slate-200';
}

function renderTable(header: string[] | null, rows: string[][], key: string): React.ReactNode {
  const colCount = Math.max(header?.length ?? 0, ...rows.map((r) => r.length));
  const pad = (r: string[]) => [...r, ...Array(Math.max(0, colCount - r.length)).fill('')];
  return (
    <div key={key} className="my-4 overflow-x-auto rounded-xl border border-slate-700/60 bg-slate-950/40">
      <table className="min-w-full border-collapse text-sm">
        {header && (
          <thead>
            <tr>
              {pad(header).map((h, ci) => (
                <th
                  key={ci}
                  className="px-4 py-2.5 text-center font-semibold text-cyan-300 bg-cyan-950/40 border-b border-slate-700/60 border-r last:border-r-0 whitespace-nowrap"
                >
                  {renderInline(h, `${key}-h${ci}`)}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className="odd:bg-white/[0.02] hover:bg-cyan-500/5 transition-colors">
              {pad(r).map((c, ci) => (
                <td
                  key={ci}
                  className={`px-4 py-2 text-center border-t border-slate-800 border-r last:border-r-0 whitespace-nowrap ${cellTone(c)}`}
                >
                  {renderInline(c, `${key}-${ri}-${ci}`)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const HEADING_STYLES: Record<number, string> = {
  1: 'text-lg font-extrabold text-white mt-8 mb-3 pb-2 border-b border-cyan-500/30',
  2: 'text-base font-bold text-purple-300 mt-6 mb-2 pb-1 border-b border-white/5',
  3: 'text-[0.95rem] font-bold text-cyan-300 mt-5 mb-1.5',
};

/**
 * Render a plain-text (non display-math) segment, turning markdown block syntax
 * (headings, lists, tables, rules, code fences) into elements. Plain lines keep the
 * original span + <br> layout so short inline uses render exactly as before.
 */
function renderTextSegment(
  segment: string,
  key: string
): { nodes: React.ReactNode[]; hasBlock: boolean } {
  const nodes: React.ReactNode[] = [];
  const lines = applyTextFormattingRules(segment).split('\n');
  let hasBlock = false;
  let prevWasBlock = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const k = `${key}-${i}`;

    // Code fence
    if (trimmed.startsWith('```')) {
      const buf: string[] = [];
      let j = i + 1;
      while (j < lines.length && !lines[j].trim().startsWith('```')) buf.push(lines[j++]);
      nodes.push(
        <pre key={k} className="my-3 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-teal-300">
          {buf.join('\n')}
        </pre>
      );
      i = j;
      hasBlock = prevWasBlock = true;
      continue;
    }

    // Table
    const table = readTable(lines, i);
    if (table) {
      nodes.push(renderTable(table.header, table.rows, k));
      i = table.end;
      hasBlock = prevWasBlock = true;
      continue;
    }

    // Heading
    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      const level = Math.min(heading[1].length, 3);
      const Tag = (`h${level + 1}`) as 'h2' | 'h3' | 'h4';
      nodes.push(
        <Tag key={k} className={`font-sans ${HEADING_STYLES[level]}`}>
          {renderInline(heading[2].replace(/#+$/, '').trim(), k)}
        </Tag>
      );
      hasBlock = prevWasBlock = true;
      continue;
    }

    // Horizontal rule
    if (/^([-*_─━])\1{2,}$/.test(trimmed.replace(/\s/g, ''))) {
      nodes.push(<hr key={k} className="my-4 border-slate-800" />);
      hasBlock = prevWasBlock = true;
      continue;
    }

    // Lists (consecutive items grouped)
    const listMatch = /^\s*(?:([-*+•])|(\d+)[.)])\s+/.exec(line);
    if (listMatch) {
      const ordered = !listMatch[1];
      const items: string[] = [];
      let j = i;
      while (j < lines.length) {
        const m = /^\s*(?:([-*+•])|(\d+)[.)])\s+(.*)$/.exec(lines[j]);
        if (!m || !m[1] !== ordered) break;
        items.push(m[3]);
        j++;
      }
      const ListTag = ordered ? 'ol' : 'ul';
      nodes.push(
        <ListTag
          key={k}
          className={`my-2 ml-6 space-y-1 font-sans ${ordered ? 'list-decimal' : 'list-disc'} marker:text-cyan-400`}
          start={ordered ? Number(listMatch[2]) || 1 : undefined}
        >
          {items.map((it, ii) => (
            <li key={ii} className="pl-1 leading-relaxed">{renderInline(it, `${k}-${ii}`)}</li>
          ))}
        </ListTag>
      );
      i = j - 1;
      hasBlock = prevWasBlock = true;
      continue;
    }

    // Plain line: keep the original span + <br> behaviour
    if (prevWasBlock) {
      if (!trimmed) continue; // swallow blank lines right after a block; blocks carry their own margin
    } else if (i > 0) {
      nodes.push(<br key={`br-${k}`} />);
    }
    prevWasBlock = false;
    if (line) {
      nodes.push(
        <span key={`t-${k}`} className="whitespace-pre-wrap font-sans font-normal">
          {renderInline(line, k)}
        </span>
      );
    }
  }

  return { nodes, hasBlock };
}

// ─── MathRenderer Props ────────────────────────────────────────────────────────
interface MathRendererProps {
  /** Raw AI text that may contain $...$ inline or $$...$$ display math */
  text: string;
  /** Force the entire content into display mode (centres equation) */
  displayMode?: boolean;
  className?: string;
  /** When true the outer wrapper is a <div> not a <span> (use for block contexts) */
  block?: boolean;
}

// ─── Main MathRenderer ────────────────────────────────────────────────────────
export const MathRenderer = memo<MathRendererProps>(({ text, displayMode = false, className = '', block = false }) => {
  const nodes = useMemo(() => {
    if (!text) return null;

    // 1. Strip / convert any legacy HTML / MathML
    let cleaned = cleanResponseText(text);
    if (!cleaned) return null;

    // 2. Convert programming syntax to math (x^2, sqrt, <=, etc) safely
    cleaned = convertProgrammingSyntaxToMath(cleaned);

    // 3. If the whole thing is raw math (no $ delimiters), render as a display block
    if (displayMode || (!cleaned.includes('$') && !cleaned.includes('\\(') && !cleaned.includes('\\[') && isRawMath(cleaned))) {
      return (
        <div className={`math-display-block ${className}`}>
          <SingleMathBlock math={cleaned} displayMode={true} />
        </div>
      );
    }

    // 4. Convert text-based matrices to LaTeX then safely wrap bare commands
    let processed = convertTextMatricesToLatex(cleaned);
    processed = wrapRawLatexCommands(processed);

    // 5. Split on display math ($$...$$); text segments get markdown + inline math handling
    const parts = processed.split(/(\$\$[\s\S]*?\$\$)/g);

    const rendered: React.ReactNode[] = [];
    let hasBlock = false;

    parts.forEach((part, index) => {
      if (!part) return;

      if (part.length > 3 && part.startsWith('$$') && part.endsWith('$$')) {
        hasBlock = true;
        const math = part.slice(2, -2).trim();
        rendered.push(
          <div key={index} className="math-display-block">
            <SingleMathBlock math={math} displayMode={true} />
          </div>
        );
      } else {
        const seg = renderTextSegment(part, `s${index}`);
        if (seg.hasBlock) hasBlock = true;
        rendered.push(...seg.nodes);
      }
    });

    // If any display-math blocks exist we must return a <div> not <span>
    if (hasBlock || block) return { nodes: rendered, needsDiv: true };
    return { nodes: rendered, needsDiv: false };
  }, [text, displayMode, className, block]);

  if (!nodes) return null;

  if (typeof nodes === 'object' && 'needsDiv' in nodes) {
    const { nodes: children, needsDiv } = nodes as { nodes: React.ReactNode[]; needsDiv: boolean };
    if (needsDiv) {
      return <div className={`math-content ${className}`}>{children}</div>;
    }
    return <span className={`math-content ${className}`}>{children}</span>;
  }

  // displayMode single-block path (already a <div>)
  return nodes as React.ReactElement;
});
MathRenderer.displayName = 'MathRenderer';

// ─── Convenience wrapper: always renders as a <div> block ─────────────────────
export const MathBlock: React.FC<{ text: string; className?: string }> = memo(({ text, className = '' }) => (
  <MathRenderer text={text} block={true} className={className} />
));
MathBlock.displayName = 'MathBlock';
