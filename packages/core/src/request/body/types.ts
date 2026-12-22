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
}

/** Limits that keep parsing cheap whatever the client sends. */
export const MAX_FIELDS = 1_000;

/**
 * The same for the query and the cookies, which cost nothing to pad: the
 * most that fit in the 16 kB Node takes for the head of a request, so none
 * can be pushed out there.
 */
export const MAX_HEAD_FIELDS = 8_192;
