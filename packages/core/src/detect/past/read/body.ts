import { bodyValues, mediaTypes } from '../../../request/body/index.ts';
import type { Limit } from '../../../request/body/types.ts';
import { addValue, type PastValues } from '../values.ts';
import { eachPair } from './pairs.ts';
import { eachText, type Take } from './tree.ts';

const URL_ENCODED = 'application/x-www-form-urlencoded';

/** The body parsed when it says that it is JSON, and is. */
function jsonOf(body: string, contentType: string): { root: unknown } | undefined {
  const [type = '', ...others] = mediaTypes(contentType);
  if (others.length || (type !== 'application/json' && !type.endsWith('+json'))) return undefined;
  try {
    return { root: JSON.parse(body.charCodeAt(0) === 0xfeff ? body.slice(1) : body) };
  } catch {
    return undefined;
  }
}

/** Adds every value of a body, read as `bodyValues` reads it but for the number it keeps. */
export function addBody(
  past: PastValues,
  body: string,
  contentType: string,
  bytes: Uint8Array | undefined,
  limit: Limit,
): void {
  const take: Take = (text, at, isName) => addValue(past, text, at, isName);
  const json = jsonOf(body, contentType);
  if (json) {
    eachText(json.root, past.tree, take, limit);
    return;
  }
  const isForm = contentType.toLowerCase().trim() === URL_ENCODED && !/^\s*[<[{"]/.test(body);
  const rest = isForm ? eachPair(body, past.tree, take, limit) : body;
  if (!rest && isForm) return;
  for (const value of bodyValues(rest, contentType, bytes, limit))
    addValue(past, value.value, value, value.isKey);
}
