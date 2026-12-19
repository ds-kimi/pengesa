import { htmlEntityDecode } from '../../decode/entities.ts';
import type { Candidate } from '../candidates.ts';
import { firstMatch, type SinkMatch } from '../match.ts';
import type { HtmlToken } from './token.ts';
import { tokenizeHtml } from './tokenize.ts';

/** Attributes whose value is a URL the browser may run or load. */
const URL_ATTRIBUTES = new Set([
  'href',
  'src',
  'action',
  'formaction',
  'data',
  'xlink:href',
  'poster',
]);
// A data: URL is a document of its own unless it is one of the raster
// image types, which every `<img src>` inlined by a build tool uses.
const ACTIVE_URL =
  /^(?:javascript:|vbscript:|data:(?!image\/(?:png|jpe?g|gif|webp|avif|bmp)[;,]))/i;
// What a value needs to do more in CSS than name a colour or a size.
const ACTIVE_CSS = /[:;(){}\\<]/;

/**
 * True when a URL starts with a scheme the browser runs. Its URL parser
 * drops tabs and line breaks anywhere and leading control characters, so
 * `java\tscript:` runs; here every character up to the space is dropped
 * before the test. https://url.spec.whatwg.org/#url-parsing
 */
function isActiveUrl(written: string): boolean {
  // The browser resolves character references in the attribute before it
  // parses the URL, so `java&#x09;script:` is the same link.
  const url = htmlEntityDecode(written);
  let compact = '';
  for (let i = 0; i < url.length && compact.length < 32; i++) {
    if (url.charCodeAt(i) > 32) compact += url[i];
  }
  return ACTIVE_URL.test(compact);
}

/** Index of the token that contains offset `at` (binary search). */
function tokenAt(tokens: readonly HtmlToken[], at: number): number {
  let lo = 0;
  let hi = tokens.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((tokens[mid] as HtmlToken).end <= at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Why a value inside one attribute value is still dangerous there. */
function inAttribute(
  html: string,
  token: HtmlToken,
  start: number,
  end: number,
): string | undefined {
  const name = token.attribute ?? '';
  if (name.startsWith('on')) return 'value inside an event handler attribute';
  if (name === 'srcdoc') return 'value inside a srcdoc attribute';
  if (name === 'style') {
    return ACTIVE_CSS.test(html.slice(start, end))
      ? 'value writes CSS in a style attribute'
      : undefined;
  }
  const leads = start === token.start && URL_ATTRIBUTES.has(name);
  return leads && isActiveUrl(html.slice(start, token.end))
    ? `value sets a script URL in ${name}`
    : undefined;
}

function structureChange(
  html: string,
  tokens: readonly HtmlToken[],
  start: number,
  end: number,
): string | undefined {
  const token = tokens[tokenAt(tokens, start)];
  if (!token) return undefined;
  if (end > token.end || token.kind === 'markup') return 'value adds HTML markup';
  return token.kind === 'value' ? inAttribute(html, token, start, end) : undefined;
}

/**
 * Looks for a request value that is reflected in HTML about to be sent and
 * is more than text there: it opens a tag, leaves an attribute value, or
 * sits where the browser runs it (an event handler, a `javascript:` URL).
 *
 * A value that stays inside a `<script>` block is left alone: frameworks
 * put request data in inline scripts as JSON all the time, and telling a
 * broken string from a whole one needs a JavaScript parser. docs/limits.md
 * lists it.
 */
export function detectReflectedXss(
  html: string,
  candidates: readonly Candidate[],
): SinkMatch | undefined {
  let tokens: HtmlToken[] | undefined;
  return firstMatch(html, candidates, (text, offsets) => {
    tokens ??= tokenizeHtml(html);
    for (const start of offsets) {
      const reason = structureChange(html, tokens, start, start + text.length);
      if (reason) return reason;
    }
    return undefined;
  });
}
