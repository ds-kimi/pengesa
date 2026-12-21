import { type Part, VALUE } from './parts.ts';

// Two lists are as long as the data makes them. `IN (1, 2, 3)` and `IN (4)`
// are one query, so a list of values collapses to `(?)`. An insert of one
// row and of ten are one query, so equal rows collapse to the first; the
// number of columns in a row is part of the query and stays.

interface Group {
  /** Index of the opening bracket in the output. */
  at: number;
  /** `list` after IN or ARRAY, `row` in a list of rows, else undefined. */
  kind: 'list' | 'row' | undefined;
  /** Whether the content so far alternates value, comma, value. */
  values: boolean;
  /** Whether the next part should be a value. */
  wantValue: boolean;
  /** The last row closed directly inside this group. */
  row?: { from: number; to: number } | undefined;
}

function isPunct(part: Part | undefined, text: string): boolean {
  return part?.kind === 'punct' && part.text === text;
}

/** What a bracket that opens now holds, from what stands before it. */
function kindOf(out: readonly Part[], parent: Group, bracket: string): Group['kind'] {
  const before = out.at(-1);
  if (bracket === '[') return before?.text === 'array' ? 'list' : undefined;
  if (before?.kind === 'word') {
    if (before.text === 'in') return 'list';
    return before.text === 'values' || before.text === 'value' ? 'row' : undefined;
  }
  if (isPunct(before, '(')) return parent.kind === 'list' ? 'row' : undefined;
  return isPunct(before, ',') && parent.row?.to === out.length - 1 ? 'row' : undefined;
}

function track(group: Group, part: Part): void {
  if (group.wantValue && part.kind === 'value') group.wantValue = false;
  else if (!group.wantValue && isPunct(part, ',')) group.wantValue = true;
  else group.values = false;
}

/** Drops the row just closed when it repeats the one before it. */
function closeRow(out: Part[], group: Group, parent: Group): void {
  const last = parent.row;
  const follows = last?.to === group.at - 1 && isPunct(out[group.at - 1], ',');
  if (last && follows && last.to - last.from === out.length - group.at) {
    let same = 0;
    while (
      group.at + same < out.length &&
      out[last.from + same]?.text === out[group.at + same]?.text
    ) {
      same++;
    }
    if (group.at + same === out.length) {
      out.length = last.to;
      return;
    }
  }
  parent.row = { from: group.at, to: out.length };
}

/**
 * Collapses lists of values and repeated rows in one pass. Each part is
 * looked at a fixed number of times, so the cost grows with the length of
 * the query and not with its square.
 */
export function collapseLists(parts: readonly Part[]): Part[] {
  const out: Part[] = [];
  const root: Group = { at: -1, kind: undefined, values: false, wantValue: false };
  const open: Group[] = [root];
  for (const part of parts) {
    const group = open.at(-1) as Group;
    if (open.length > 1 && (isPunct(part, ')') || isPunct(part, ']'))) {
      open.pop();
      if (group.kind === 'list' && group.values && !group.wantValue) {
        out.length = group.at + 1;
        out.push(VALUE);
      }
      out.push(part);
      if (group.kind === 'row') closeRow(out, group, open.at(-1) as Group);
      continue;
    }
    track(group, part);
    if (isPunct(part, '(') || isPunct(part, '[')) {
      const kind = kindOf(out, group, part.text);
      open.push({ at: out.length, kind, values: true, wantValue: true });
    }
    out.push(part);
  }
  return out;
}
