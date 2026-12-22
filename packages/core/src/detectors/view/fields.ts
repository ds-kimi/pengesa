import {
  isMultipart,
  mediaTypes,
  parseMultipart,
  parseUrlEncoded,
} from '../../request/body/index.ts';
import type { NormalizedRequest } from '../../request/types.ts';

type Pairs = ReadonlyArray<readonly [string, string]>;

/** Fields by name, a repeated one as a list. No prototype: a client picks the names. */
export function byName(pairs: Pairs): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = Object.create(null);
  for (const [name, value] of pairs) {
    const known = out[name];
    if (known === undefined) out[name] = value;
    else if (Array.isArray(known)) known.push(value);
    else out[name] = [known, value];
  }
  return out;
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body.charCodeAt(0) === 0xfeff ? body.slice(1) : body);
  } catch {
    return undefined;
  }
}

/** Every way a handler could read `body`: as the form it says it is, and as JSON. */
function readings(body: string, contentType: string): unknown[] {
  const out = [parseJson(body)];
  if (mediaTypes(contentType).includes('application/x-www-form-urlencoded'))
    out.unshift(byName(parseUrlEncoded(body)));
  if (isMultipart(contentType)) out.unshift(byName(parseMultipart(body, contentType)));
  return out;
}

/**
 * True when two readings of a field agree. Node 22 and 24 run out of stack
 * on a list a few thousand levels deep: thrown here, it would let the
 * request past every detector that reads the body.
 */
function agree(a: unknown, b: unknown): boolean {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/** One object with the fields of all of them; a field they disagree on holds a list. */
function together(objects: readonly object[]): Record<string, unknown> {
  const out: Record<string, unknown> = Object.create(null);
  for (const object of objects) {
    for (const [name, value] of Object.entries(object)) {
      const known = out[name];
      const same = known === undefined || agree(known, value);
      out[name] = same ? value : [known, value];
    }
  }
  return out;
}

/**
 * The body as the handler reads it. JSON is read whatever type it was sent
 * as, since `request.json()` does not look at the type. When the type and
 * the text do not agree, which no honest client does, nobody can say which
 * reading the handler takes: the fields of each are there.
 */
export function parseBody(request: NormalizedRequest): unknown {
  const { body, bodyOthers, contentType } = request;
  const texts = [body, ...bodyOthers].filter((text) => text !== undefined);
  const all = texts
    .flatMap((text) => readings(text, contentType))
    .filter((value) => value !== undefined);
  const objects = all.filter((value) => typeof value === 'object' && value !== null);
  return objects.length > 1 ? together(objects as object[]) : (objects[0] ?? all[0]);
}
