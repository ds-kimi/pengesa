import { unpack } from '../../base64/unpack.ts';
import { MAX_TRANSFORM_LENGTH } from '../../transforms.ts';
import { readableText, UNREADABLE } from './base64.ts';
import { HAS } from './glance.ts';

/** What some decoding changes, and the start of JSON. */
const CODED = /%(?:[\da-f]{2}|u)|&(?:#|[a-z]{2})|\\[ux]|\0|^(?:j:)?\s*[[{"]/i;
const MAY_BE_JSON = /^[\s[{"j]/i;
/** From here on, a normal form can make another text of a character, also an ASCII one. */
const FOLDED = /[\u0370-\uffff]/;

/**
 * The text in capitals when they do not lead back to it: those of U+0390 are
 * three characters, and an application may write a value in capitals.
 */
function capitals(text: string): string[] {
  const upper = text.toUpperCase();
  return upper.toLowerCase() === text.toLowerCase() ? [] : [upper];
}

/** The forms of a text in other scripts, or full-width ones; nothing when it has to be decoded. */
function folded(value: string): string[] | undefined {
  const plain = value.normalize('NFKC');
  if (CODED.test(plain)) return undefined;
  return [...new Set([value, plain, value.normalize('NFC'), ...capitals(value)])];
}

/**
 * The texts that `value` can be read as without much work, itself first.
 * Undefined when it has to be decoded or unpacked for that, by `openedTexts`.
 * `flags` is what `glance` found in it.
 */
export function plainTexts(value: string, flags: number): readonly string[] | undefined {
  if ((flags & HAS.coded || MAY_BE_JSON.test(value)) && CODED.test(value)) return undefined;
  if (flags & HAS.wide) return folded(value);
  // Digits alone never decode to three readable characters in a row.
  const text = flags & HAS.letter ? readableText(value) : undefined;
  if (text === undefined) return [value];
  // All of it is text, or it starts like JSON: somebody wrote it as base64.
  return text.includes(UNREADABLE) && !CODED.test(text) ? [value, text] : undefined;
}

/** Every text that `value` holds once it is decoded and unpacked, itself among them. */
export function openedTexts(value: string): string[] {
  const { forms, asIs } = unpack(value);
  for (const form of [...forms])
    if (form.length <= MAX_TRANSFORM_LENGTH && FOLDED.test(form))
      for (const other of [form.normalize('NFKC'), form.normalize('NFC'), ...capitals(form)])
        forms.add(other);
  return [...forms.add(value), ...asIs];
}
