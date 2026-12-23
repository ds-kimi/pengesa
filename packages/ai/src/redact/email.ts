const LOCAL = /^[\p{L}\p{M}\p{N}._%+-]$/u;
const DOMAIN = /^[\p{L}\p{M}\p{N}.-]$/u;
// Anywhere in what follows the `@`: `-- ` or `-1` right after an address is how a payload goes on.
const TOP_LEVEL = /\.[\p{L}\p{M}]{2,}/u;
/** `@` as a URL holds it, encoded once or twice. */
const ENCODED_AT = /%(?:25)?40/g;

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
  const plain = text.replace(ENCODED_AT, '@');
  const masked = maskPlain(plain, nameOf);
  // With no address in it, the text keeps its own spelling: it may be the payload.
  return masked === plain ? text : masked;
}

function maskPlain(text: string, nameOf: (email: string) => string): string {
  let out = '';
  let done = 0;
  for (let at = text.indexOf('@'); at >= 0; at = text.indexOf('@', at + 1)) {
    let start = at;
    while (start > done && LOCAL.test(text[start - 1] as string)) start--;
    let end = at + 1;
    while (end < text.length && DOMAIN.test(text[end] as string)) end++;
    while (end > at + 1 && /[.-]/.test(text[end - 1] as string)) end--;
    if (start === at || !TOP_LEVEL.test(text.slice(at + 1, end))) continue;
    out += `${text.slice(done, start)}${nameOf(text.slice(start, end))}`;
    done = end;
    at = end - 1;
  }
  return out + text.slice(done);
}
