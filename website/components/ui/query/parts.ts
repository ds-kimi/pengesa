export interface Part {
  text: string;
  /** `value`: still one value. `breach`: a piece of it that became code. `lost`: hidden by it. */
  as?: 'value' | 'breach' | 'lost';
  label?: string;
}

interface PlacedPart {
  part: Part;
  /** Offset in the query: two pieces can hold the same text, never the same place. */
  start: number;
  /** How far down its label hangs: the last label of a line is the highest. */
  level: number;
}

export interface PlacedLine {
  start: number;
  labels: number;
  parts: PlacedPart[];
}

export function placeParts(lines: Part[][]): PlacedLine[] {
  let at = 0;
  return lines.map((line) => {
    const start = at;
    const labels = line.filter((part) => part.label).length;
    let level = labels;
    const parts = line.map((part) => {
      if (part.label) level -= 1;
      const placed = { part, start: at, level };
      at += part.text.length;
      return placed;
    });
    return { start, labels, parts };
  });
}
