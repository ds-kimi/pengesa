import {
  isMultipart,
  mediaTypes,
  parseMultipart,
  parseUrlEncoded,
} from '../../../request/body/index.ts';
import { web } from '../../../web.ts';

type Pairs = ReadonlyArray<readonly [string, string]>;

/** Pairs in front that are read in every way a parser may: no real form has more. */
const CLOSELY = 1_000;

/**
 * All fields of a form. A detector asks for a field by its name, so padding
 * in front must not hide one. Past the first ones they are read as the
 * platform does: a megabyte of broken escapes, each read in every way, takes
 * a quarter of a second.
 */
function fieldsOf(body: string): Pairs {
  const pairs = body.split('&');
  const first = parseUrlEncoded(pairs.slice(0, CLOSELY).join('&'), Number.POSITIVE_INFINITY);
  if (pairs.length <= CLOSELY) return first;
  return [...first, ...new web.URLSearchParams(pairs.slice(CLOSELY).join('&'))];
}

/** The fields of `body` as each kind of form that its type names. */
export function formsIn(body: string, contentType: string): Pairs[] {
  const out: Pairs[] = [];
  if (isMultipart(contentType))
    out.push(parseMultipart(body, contentType, Number.POSITIVE_INFINITY));
  if (mediaTypes(contentType).includes('application/x-www-form-urlencoded'))
    out.push(fieldsOf(body));
  return out;
}
