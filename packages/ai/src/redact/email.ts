const LOCAL = /^[A-Za-z0-9._%+-]$/;
const DOMAIN = /^[A-Za-z0-9.-]$/;
const TOP_LEVEL = /\.[A-Za-z]{2,}$/;

/**
 * `text` with every email address replaced by what `nameOf` gives, `[email]` by default. A scan outward
 * from each `@` rather than one regular expression: the obvious pattern
 * backtracks quadratically on a long run of address characters with no
 * `@`, and attack payloads are exactly such input.
 */
export function maskEmails(
  text: string,
  nameOf: (email: string) => string = () => '[email]',
): string {
  let out = '';
  let done = 0;
  for (let at = text.indexOf('@'); at >= 0; at = text.indexOf('@', at + 1)) {
    let start = at;
    while (start > done && LOCAL.test(text[start - 1] as string)) start--;
    let end = at + 1;
    while (end < text.length && DOMAIN.test(text[end] as string)) end++;
    while (end > at + 1 && text[end - 1] === '.') end--;
    if (start === at || !TOP_LEVEL.test(text.slice(at + 1, end))) continue;
    out += `${text.slice(done, start)}${nameOf(text.slice(start, end))}`;
    done = end;
    at = end - 1;
  }
  return out + text.slice(done);
}
