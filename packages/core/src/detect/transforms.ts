import { variants } from '../decode/variants.ts';
import { flattenJson } from '../request/body/parse/json.ts';
import type { UserValue } from '../request/body/types.ts';
import { web } from '../web.ts';

// An application rarely passes a request value to a sink untouched. These are
// the common things it does on the way: decode, trim, change case, parse
// JSON, decode base64, normalise Unicode, collapse whitespace. A sink check
// looks for every one of these forms.

const BASE64 = /^[A-Za-z0-9+/_-]{8,}={0,2}$/;
const utf8 = new web.TextDecoder('utf-8', { fatal: true });
/**
 * Leaves of one JSON value that are also looked for transformed. The others
 * are looked for as they are: fields put in front of a payload must not hide
 * it, and `MAX_TRANSFORM_LENGTH` already bounds how many a value can hold.
 */
const TRANSFORMED_LEAVES = 64;
/** Longer values are matched as they are, without transforms. */
export const MAX_TRANSFORM_LENGTH = 8_192;

/** True when decoded bytes hold control characters: data, not a value. */
function isBinary(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 9 || (code > 13 && code < 32)) return true;
  }
  return false;
}

/** The text a base64 (or base64url) value decodes to, when it is text. */
export function base64Text(value: string): string | undefined {
  if (!BASE64.test(value)) return undefined;
  try {
    const binary = web.atob(value.replace(/-/g, '+').replace(/_/g, '/'));
    const text = utf8.decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
    return isBinary(text) ? undefined : text;
  } catch {
    return undefined;
  }
}

/** String leaves and keys of a value that is itself JSON, or a JSON cookie of cookie-parser (`j:`). */
export function jsonLeaves(sent: string): string[] {
  const value = sent.startsWith('j:') ? sent.slice(2) : sent;
  const first = value.trimStart()[0];
  if (first !== '{' && first !== '[' && first !== '"') return [];
  try {
    const out: UserValue[] = [];
    flattenJson(JSON.parse(value), out, MAX_TRANSFORM_LENGTH);
    return out.map((leaf) => leaf.value);
  } catch {
    return [];
  }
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
 */
export function transforms(value: string): string[] {
  if (value.length > MAX_TRANSFORM_LENGTH) return longForms(value);
  const forms = new Set<string>(variants(value));
  const late: string[] = [];
  for (const form of [...forms]) {
    const decoded = base64Text(form);
    if (decoded !== undefined) forms.add(decoded);
    const leaves = jsonLeaves(form);
    for (const leaf of leaves.splice(0, TRANSFORMED_LEAVES)) forms.add(leaf);
    late.push(...leaves);
  }
  for (const form of [...forms]) {
    // NFKC turns a fullwidth quote (U+FF07) into a real one; an application
    // that normalises names before a query hands the attacker that quote.
    forms.add(form.normalize('NFKC'));
    forms.add(form.normalize('NFC'));
    forms.add(form.replace(/\s+/g, ' '));
  }
  for (const form of [...forms]) {
    forms.add(form.trim());
    forms.add(form.toLowerCase());
    forms.add(form.toUpperCase());
  }
  for (const leaf of late) forms.add(leaf);
  forms.delete('');
  return [...forms];
}
