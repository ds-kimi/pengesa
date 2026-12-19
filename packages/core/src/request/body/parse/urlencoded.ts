import { lenientForms } from '../../../decode/lenient.ts';
import { percentDecode } from '../../../decode/percent.ts';
import { MAX_FIELDS } from '../types.ts';

/**
 * Splits `a=1&b=2`, decoding `+` and percent escapes. A value with an
 * escape that does not decode is listed again in each form a forgiving
 * decoder gives it (see `lenientForms`).
 */
export function parseUrlEncoded(
  input: string,
  limit: number = MAX_FIELDS,
): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  if (!input) return out;
  for (const pair of input.split('&')) {
    if (out.length >= limit) break;
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const key = eq === -1 ? pair : pair.slice(0, eq);
    const value = eq === -1 ? '' : pair.slice(eq + 1);
    const name = percentDecode(key, true);
    out.push([name, percentDecode(value, true)]);
    for (const form of lenientForms(value, true)) out.push([name, form]);
  }
  return out;
}
