import { web } from '../web.ts';
import { decodeWhole } from './percent.ts';

// `ignoreBOM` keeps the mark: see `percentDecode`.
const loose = new web.TextDecoder('utf-8', { fatal: false, ignoreBOM: true });
const strict = new web.TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const RUN = /(?:%[0-9a-fA-F]{2})+/g;
const STRAY = /%(?![0-9a-fA-F]{2})/;
/** An escape that is not one ASCII character, the only kind decoders can disagree on. */
const DOUBTFUL = /%(?![0-7][0-9a-fA-F])/;

/** What `new URL()` writes as an escape in a query and in a path. Next to a broken one, it stays one. */
const BY_URL = {
  query: /["'<>\x80-\ud7ff\ue000-\uffff]/g,
  path: /["<>`{}\x80-\ud7ff\ue000-\uffff]/g,
};

/** A run of escapes as text, or undefined when its bytes are not UTF-8. */
function decodeRun(run: string): string | undefined {
  const bytes = new Uint8Array(run.length / 3);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Number.parseInt(run.substr(i * 3 + 1, 2), 16);
  try {
    return strict.decode(bytes);
  } catch {
    return undefined;
  }
}

/**
 * The text as `querystring` and `URLSearchParams` give it: once an escape is
 * broken, a character sent bare is a byte like the escaped ones.
 */
function asBytes(sent: string): string {
  const text = sent.replace(/%([0-9a-fA-F]{2})/g, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
  return loose.decode(Uint8Array.from(text, (c) => c.charCodeAt(0)));
}

/**
 * What decoders that refuse to fail make of a value `decodeURIComponent`
 * rejects (`%ff`, a lone `%`). `qs` and `cookie` hand the application the
 * text as it was sent; Hono decodes the escapes that are valid and keeps
 * the others. Either way the quote next to the broken escape arrives
 * intact, in a text that is not the one `percentDecode` gives. Empty for a
 * value every decoder agrees on. With `plus`, `+` is a space.
 */
export function lenientForms(input: string, plus = false): string[] {
  if (!DOUBTFUL.test(input) || decodeWhole(input) !== undefined) return [];
  const sent = plus ? input.replace(/\+/g, ' ') : input;
  let broken = STRAY.test(sent);
  const partly = sent.replace(RUN, (run) => {
    const text = decodeRun(run);
    if (text === undefined) broken = true;
    return text ?? run;
  });
  if (!broken) return [];
  // Hono decodes the URL that `Request` gives, not the one that was sent.
  const url = sent.replace(plus ? BY_URL.query : BY_URL.path, (c) =>
    c === "'" ? '%27' : encodeURIComponent(c),
  );
  const ofUrl = url.replace(RUN, (run) => decodeRun(run) ?? run);
  const bytes = /[\x80-\uffff]/.test(sent) ? [asBytes(sent)] : [];
  return [...new Set([sent, partly, ofUrl, ...bytes])];
}
