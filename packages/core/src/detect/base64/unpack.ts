import { variants } from '../../decode/variants.ts';
import { flattenJson } from '../../request/body/parse/json.ts';
import type { UserValue } from '../../request/body/types.ts';
import { base64Texts } from './text.ts';

/** Longest value that is unpacked: more than the 16 kB of headers Node takes. */
export const MAX_UNPACK_LENGTH = 65_536;
/**
 * Texts found inside one value that are unpacked and transformed in turn. The
 * others are looked for as they are: fields put in front of a payload must
 * not hide it.
 */
const MAX_OPENED = 64;
/** Leaves read from one value that is JSON. */
const MAX_LEAVES = 8_192;
/** Base64 of JSON with an encoded field is three layers; nothing honest has more. */
const MAX_LAYERS = 3;

/** String leaves and keys of a value that is itself JSON, or a JSON cookie of cookie-parser (`j:`). */
export function jsonLeaves(sent: string): string[] {
  const value = sent.startsWith('j:') ? sent.slice(2) : sent;
  const first = value.trimStart()[0];
  if (first !== '{' && first !== '[' && first !== '"') return [];
  try {
    const out: UserValue[] = [];
    flattenJson(JSON.parse(value), out, MAX_LEAVES);
    return out.map((leaf) => leaf.value);
  } catch {
    return [];
  }
}

/**
 * The decoded forms of `value` and of what it holds when it is JSON or
 * base64, one inside the other: a cursor is base64 of JSON, and
 * `btoa(encodeURIComponent(text))` is how a browser encodes text. `asIs` are
 * the texts beyond the limits, and readings that are not worth transforming.
 */
export function unpack(value: string): { forms: Set<string>; asIs: string[] } {
  const forms = new Set(variants(value));
  const asIs: string[] = [];
  let opened = 0;
  let layer = [...forms];
  for (let depth = 0; depth < MAX_LAYERS && layer.length; depth++) {
    const inside: string[] = [];
    for (const form of layer) {
      const decoded = base64Texts(form);
      asIs.push(...decoded.asIs);
      for (const text of [...decoded.texts, ...jsonLeaves(form)]) {
        if (opened >= MAX_OPENED) asIs.push(text);
        else if (!forms.has(text)) {
          opened++;
          for (const variant of variants(text)) inside.push(variant);
        }
      }
    }
    for (const form of inside) forms.add(form);
    layer = inside;
  }
  return { forms, asIs };
}
