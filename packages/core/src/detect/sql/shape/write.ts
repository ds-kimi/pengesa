import { KEYWORDS, type Part } from './parts.ts';

const TIGHT_BEFORE = new Set([',', ')', ']', ';', '.', ':']);
const TIGHT_AFTER = new Set(['(', '[', '.', ':']);

function spaced(before: Part, part: Part): boolean {
  if (before.kind === 'punct' && TIGHT_AFTER.has(before.text)) return false;
  if (part.kind !== 'punct') return true;
  if (TIGHT_BEFORE.has(part.text)) return false;
  // `count(*)` and `tags[?]`, but `in (?)` and `and (...)`.
  if (before.kind === 'word') return part.text === '(' && KEYWORDS.has(before.text);
  return before.kind !== 'name';
}

/**
 * Writes parts as one line of SQL, spaced the same way whatever the query
 * looked like. A semicolon at the end says nothing and is left out.
 */
export function writeShape(parts: readonly Part[]): string {
  let end = parts.length;
  while (end > 0 && parts[end - 1]?.kind === 'punct' && parts[end - 1]?.text === ';') end--;
  let text = '';
  for (let i = 0; i < end; i++) {
    const part = parts[i] as Part;
    const before = parts[i - 1];
    text += before && spaced(before, part) ? ` ${part.text}` : part.text;
  }
  return text;
}
