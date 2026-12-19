/** A value the client controls, with where it came from. */
export type ValueSource = 'path' | 'query' | 'header' | 'cookie' | 'body' | 'param';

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
export const MAX_DEPTH = 32;
