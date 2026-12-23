import { MAX_UNPACK_LENGTH, unpack } from './base64/unpack.ts';

// An application rarely passes a request value to a sink untouched. These are
// the common things it does on the way: decode, trim, change case, parse
// JSON, decode base64, normalise Unicode, collapse whitespace. A sink check
// looks for every one of these forms.

/** Longer values are matched as they are, without transforms. */
export const MAX_TRANSFORM_LENGTH = 8_192;

const NOT_ASCII = /[\x80-\uffff]/;

/** Adds each form normalised, with whitespace runs collapsed, trimmed, lowercased and uppercased. */
function addShaped(forms: Set<string>): void {
  const short = (form: string) => form.length <= MAX_TRANSFORM_LENGTH;
  for (const form of [...forms].filter(short)) {
    // NFKC turns a fullwidth quote (U+FF07) into a real one; an application
    // that normalises names before a query hands the attacker that quote.
    // ASCII has one form only, and normalising it costs more than looking.
    if (NOT_ASCII.test(form)) forms.add(form.normalize('NFKC')).add(form.normalize('NFC'));
    forms.add(form.replace(/\s+/g, ' '));
  }
  for (const form of [...forms].filter(short)) {
    forms.add(form.trim());
    forms.add(form.toLowerCase());
    forms.add(form.toUpperCase());
  }
}

/** What `JSON.stringify` writes another way: `"`, `\`, control characters, half a surrogate pair. */
const ESCAPED_IN_JSON = /[^ !#-[\]-\ud7ff\ue000-\uffff]/;

/**
 * The value as it stands in the JSON an application writes again, as in
 * `'${JSON.stringify(req.body)}'`: one `"` next to the payload changes the text.
 * A quote alone would be `\"`, which commands of the developer hold.
 */
function inJson(value: string): string[] {
  return value.length > 3 && ESCAPED_IN_JSON.test(value)
    ? [JSON.stringify(value).slice(1, -1)]
    : [];
}

/**
 * Forms of a value over the length limit. Blanks are free to add and
 * applications trim them, so a value made long by them alone is looked for
 * like the short one it becomes.
 */
function longForms(value: string): string[] {
  const short = value.replace(/\s+/g, ' ').trim();
  const forms = [value, value.trim()];
  return short.length > MAX_TRANSFORM_LENGTH ? forms : [...forms, ...transforms(short)];
}

/**
 * Every form of `value` a sink should look for: the value, its decoded
 * variants, what it holds when it is base64 or JSON, each of those in
 * Unicode normal form and with whitespace runs collapsed, and all of them
 * trimmed, lowercased and uppercased. The value itself comes first.
 *
 * A long value is still unpacked: one field of padding in a JSON parameter
 * would otherwise hide the others.
 */
export function transforms(value: string): string[] {
  const long = value.length > MAX_TRANSFORM_LENGTH ? longForms(value) : [];
  if (value.length > MAX_UNPACK_LENGTH) return [...long, ...inJson(value)];
  const { forms, asIs } = unpack(value);
  addShaped(forms);
  for (const form of [...long, ...asIs, ...inJson(value)]) forms.add(form);
  forms.delete('');
  return [...forms];
}
