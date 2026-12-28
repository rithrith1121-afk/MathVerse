/**
 * Question Extractor — Identifies and separates individual mathematical questions
 * from extracted document text while preserving original numbering.
 */

export interface ExtractedQuestion {
  id: string;
  numberLabel: string;
  text: string;
  sourcePage?: number;
  selected: boolean;
}

const QUESTION_START_REGEX =
  /^(?:(?:Q(?:uestion)?\s*\.?\s*\d+)|(?:\d+\s*[.)])|(?:\(\s*[a-zA-Z0-9]+\s*\)))\s+/i;

export function extractQuestionsFromText(
  rawText: string,
  pageMarkers?: Array<{ page: number; text: string }>
): ExtractedQuestion[] {
  const cleaned = rawText.trim();
  if (!cleaned) return [];

  // If page markers are provided, track which page each line belongs to
  const lines = cleaned.split(/\r?\n/);
  const blocks: Array<{ label: string; lines: string[]; page?: number }> = [];

  let currentBlock: { label: string; lines: string[]; page?: number } | null = null;
  let currentPage = 1;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Detect page marker injected by PDF processor
    const pageMatch = line.match(/^---\s*Page\s+(\d+)\s*---$/i);
    if (pageMatch) {
      currentPage = parseInt(pageMatch[1], 10);
      continue;
    }

    const qMatch = line.match(QUESTION_START_REGEX);
    if (qMatch) {
      if (currentBlock && currentBlock.lines.length > 0) {
        blocks.push(currentBlock);
      }
      currentBlock = {
        label: qMatch[0].trim(),
        lines: [line],
        page: currentPage,
      };
    } else {
      if (!currentBlock) {
        currentBlock = {
          label: 'Question 1',
          lines: [line],
          page: currentPage,
        };
      } else {
        currentBlock.lines.push(line);
      }
    }
  }

  if (currentBlock && currentBlock.lines.length > 0) {
    blocks.push(currentBlock);
  }

  if (blocks.length === 0) {
    return [
      {
        id: 'q-1',
        numberLabel: 'Question 1',
        text: cleaned,
        sourcePage: pageMarkers?.[0]?.page ?? 1,
        selected: true,
      },
    ];
  }

  return blocks.map((b, idx) => ({
    id: `q-${idx + 1}`,
    numberLabel: b.label || `Question ${idx + 1}`,
    text: b.lines.join('\n').trim(),
    sourcePage: b.page,
    selected: idx === 0,
  }));
}
