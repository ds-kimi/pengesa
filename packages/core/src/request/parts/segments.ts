import { lenientForms } from '../../decode/lenient.ts';
import { percentDecode, percentDecodeDeep } from '../../decode/percent.ts';
import type { UserValue } from '../body/types.ts';

/** Escapes that `decodeURI` leaves, of `#$&+,/:;=?@`. `c.req.path` of Hono is made so, and leaves `%25` too. */
const LEFT = [/%(?=2[346bcf]|3[abdf]|40)/gi, /%(?=2[3-6bcf]|3[abdf]|40)/gi];

/** What stands between the parameters of one segment, or before a fixed ending. */
const SEPARATOR = /[-._~@:,;=+!$()]/g;
/** Cuts tried from each end. The fixed part of a route is at an end, and the client cannot write past it. */
const MAX_CUTS = 3;
/** A shorter piece (`'n'` of `rock-'n'-roll`) is one the developer may have written in the query. */
const SHORTEST = 4;
/** Words and separators do nothing at a sink, however they are cut; `--` opens a comment. */
const PLAIN = /^(?!.*--)[\w.~@:,-]*$/;

/** The pieces of a segment that a route such as `/:id.json` or `/:from-:to` hands over. */
function pieces(segment: string): string[] {
  if (PLAIN.test(segment)) return [];
  const at = [...segment.matchAll(SEPARATOR)].map(({ index }) => index);
  const cuts = [...new Set([...at.slice(0, MAX_CUTS), ...at.slice(-MAX_CUTS)])];
  const ends = [...cuts, segment.length];
  const found = [-1, ...cuts].flatMap((start) =>
    ends.filter((end) => end > start + SHORTEST).map((end) => segment.slice(start + 1, end)),
  );
  return found.filter((piece) => piece !== segment);
}

/** Places a rest is taken from: more than any route has parameters in front of its `*`. */
const MAX_RESTS = 16;

/**
 * The rest of the path from each segment that holds `..`. A route
 * `/api/files/*` hands the application `..%2f..%2fa/b/c`, which climbs, while
 * the whole path does not: the names in front of it take the steps. So do
 * those of another parameter, `x%2f..`, which is why the first is not enough.
 */
function climbingRests(segments: readonly string[]): string[] {
  const starts = segments.flatMap((segment, i) =>
    i < segments.length - 1 && percentDecodeDeep(segment).includes('..') ? [i] : [],
  );
  return starts.slice(0, MAX_RESTS).map((start) => segments.slice(start).join('/'));
}

/**
 * What a router makes of a raw path: each segment, with the forms of a broken
 * escape (Hono decodes around it), and the pieces of a segment, cut before it
 * is decoded (Express) and after (Fastify); and the rest of a path that climbs.
 */
export function pathSegments(rawPath: string): UserValue[] {
  const texts = new Set(lenientForms(rawPath));
  const halves = LEFT.map((left) => rawPath.replace(left, '%25')).filter((h) => h !== rawPath);
  for (const half of halves)
    for (const text of [percentDecode(half), ...lenientForms(half)]) texts.add(text);
  const segments = rawPath.split('/');
  for (const segment of segments) {
    if (segment.length < 2) continue;
    const decoded = percentDecode(segment);
    const forms = [segment, ...lenientForms(segment)];
    for (const text of [...forms, ...pieces(segment), ...pieces(decoded)]) texts.add(text);
  }
  for (const text of climbingRests(segments)) texts.add(text);
  return [...texts].map((value) => ({ source: 'path', key: '', value }));
}
