import { web } from '../web.ts';

const strict = new web.TextDecoder('utf-8', { fatal: true });
const RUN = /(?:%[0-9a-fA-F]{2})+/g;
const STRAY = /%(?![0-9a-fA-F]{2})/;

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
 * What decoders that refuse to fail make of a value `decodeURIComponent`
 * rejects (`%ff`, a lone `%`). `qs` and `cookie` hand the application the
 * text as it was sent; Hono decodes the escapes that are valid and keeps
 * the others. Either way the quote next to the broken escape arrives
 * intact, in a text that is not the one `percentDecode` gives. Empty for a
 * value every decoder agrees on. With `plus`, `+` is a space.
 */
export function lenientForms(input: string, plus = false): string[] {
  if (!input.includes('%')) return [];
  const sent = plus ? input.replace(/\+/g, ' ') : input;
  let broken = STRAY.test(sent);
  const partly = sent.replace(RUN, (run) => {
    const text = decodeRun(run);
    if (text === undefined) broken = true;
    return text ?? run;
  });
  return broken ? [...new Set([sent, partly])] : [];
}
