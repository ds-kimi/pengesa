import { valuesOf } from '../../../context/candidates.ts';
import type { RequestContext } from '../../../context/context.ts';
import { fieldName } from './name.ts';

/** What stands between two names. */
export const BREAKS: RegExp = /[^\w$\u{80}-\u{10ffff}]+/u;

// Every browser sends these, with words such as `document` that are tables too.
const COMMON =
  /^(?:accept|cache-|connection|content-|dnt|expect|host|if-|keep-alive|origin|pragma|priority|range|referer|sec-|te$|upgrade|user-agent|via|x-forwarded-|x-requested-with)/;

/** The value, and what an application that decodes a header of its own gets from it. */
function decoded(value: string): string[] {
  try {
    return value.includes('%') ? [value, decodeURIComponent(value)] : [value];
  } catch {
    return [value];
  }
}

/**
 * The texts a request holds, to compare names with. A key is one of them when
 * no program would choose it: `{ "ann@example.com": 1 }`. The others are the
 * columns of every `INSERT` built from a body.
 */
export function textsOf(context: RequestContext): ReadonlySet<string> {
  const values = valuesOf(context).filter(({ isKey, source, key, value }) =>
    isKey ? fieldName(value) !== value : !(source === 'header' && COMMON.test(key ?? '')),
  );
  const texts = values.flatMap(({ value }) => decoded(value));
  return new Set(texts.map((text) => text.trim().toLowerCase()));
}

// `-created_at`, `name:desc`, `id,name`, `users.name`: how a client names columns.
const COLUMNS = /^[-+]?[\w$\u{80}-\u{10ffff}]+(?:[.,:;|][-+]?[\w$\u{80}-\u{10ffff}]+)*$/u;

/** The same texts, with each name of a list of columns on its own. */
export function namesIn(sent: ReadonlySet<string>): ReadonlySet<string> {
  const lists = [...sent].filter((text) => text.length <= 1_000 && COLUMNS.test(text));
  return new Set([...sent, ...lists.flatMap((text) => text.split(BREAKS))].filter(Boolean));
}
