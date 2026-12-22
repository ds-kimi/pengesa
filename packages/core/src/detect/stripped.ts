/**
 * What URL parsing removes before it reads anything: tabs and line breaks
 * anywhere, control characters and spaces at either end. `127.0.\t0.1` is
 * dialled as 127.0.0.1. https://url.spec.whatwg.org/#concept-basic-url-parser
 *
 * The ends are walked, not matched: a pattern for "blanks up to the end" is
 * tried again from each blank, and a body holds a million of them.
 */
export function stripped(url: string): string {
  let start = 0;
  let end = url.length;
  while (start < end && url.charCodeAt(start) <= 0x20) start++;
  while (end > start && url.charCodeAt(end - 1) <= 0x20) end--;
  return url.slice(start, end).replace(/[\t\n\r]/g, '');
}
