/**
 * A value the client controls, with where it came from. `stored` is a value
 * the application read back from storage, or a job's input, and handed to
 * `untrusted()`: the client wrote it earlier, in another request.
 */
export type ValueSource = 'path' | 'query' | 'header' | 'cookie' | 'body' | 'param' | 'stored';

export interface UserValue {
  source: ValueSource;
  /** Field name; for nested JSON, a dotted path such as `user.tags.0`. */
  key: string;
  value: string;
  /** True when the value is a field name rather than a field value. */
  isKey?: true;
  /** True for the name of a field that holds `{}`, which leaves no value: to Prisma it is a filter. */
  empty?: true;
}

/** Limits that keep parsing cheap whatever the client sends. */
export const MAX_FIELDS = 1_000;

/**
 * Where a parser stops: at so many values, or when this says so for the
 * number read. The second is for a reading bounded by time.
 */
export type Limit = number | ((count: number) => boolean);

export function isReached(limit: Limit, count: number): boolean {
  return typeof limit === 'number' ? count >= limit : limit(count);
}

/** `out.push(...more)` for a list of any length: spreading 120,000 values overflows the stack. */
export function append<T>(out: T[], more: readonly T[]): void {
  for (const one of more) out.push(one);
}

/**
 * The first and the last of a list the client writes: a parser that is given
 * several boundaries or charsets takes one end, and each costs a reading of
 * the whole body.
 */
export function ends<T>(list: readonly T[], most = 8): readonly T[] {
  return list.length <= most ? list : [...list.slice(0, most / 2), ...list.slice(-most / 2)];
}

/**
 * The same for the query and the cookies, which cost nothing to pad: the
 * most that fit in the 16 kB Node takes for the head of a request, so none
 * can be pushed out there.
 */
export const MAX_HEAD_FIELDS = 8_192;
