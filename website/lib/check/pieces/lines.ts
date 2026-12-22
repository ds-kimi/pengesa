import type { Part } from '../../../components/ui/query/parts.ts';

/** Characters on a line of the chart, the same on every screen: the type grows, not the line. */
const WIDTH = 33;
/** The words of a label are set in the text face, narrower than a cell. */
const LABEL_CELL = 0.7;

function cellsOf({ text, label }: Part): number {
  return Math.max(text.length, Math.ceil((label?.length ?? 0) * LABEL_CELL));
}

/**
 * Lines of parts that fit the chart. A part is never cut: a value that stayed one value has to
 * be drawn as one piece, so a long one takes a line and wraps inside its own shape.
 */
export function layLines(parts: readonly Part[]): Part[][] {
  const lines: Part[][] = [[]];
  let used = 0;
  for (const part of parts) {
    if (!part.text) continue;
    const blank = part.text.trim() === '';
    if (used && !blank && used + cellsOf(part) > WIDTH) {
      lines.push([]);
      used = 0;
    }
    lines.at(-1)?.push(part);
    used += part.text.length;
  }
  return lines;
}
