// A key every copy of pengesa agrees on: the hook of another one must know the query too.
const OWN = Symbol.for('pengesa.own-query');

/** Past this the client gives the query up, when the server did not. */
const TIMEOUT_MS = 3_000;

/** The arguments of `query()` for a query of pengesa itself. */
export function ownQuery(text: string): object {
  return { text, query_timeout: TIMEOUT_MS, [OWN]: true };
}

/** True for a query of pengesa itself, which is no call of the application. */
export function isOwnQuery(first: unknown): boolean {
  return typeof first === 'object' && first !== null && OWN in first;
}
