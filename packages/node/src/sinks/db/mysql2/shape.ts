interface Wrapper {
  pool?: { getConnection?: unknown };
  connection?: { query?: unknown };
  execute?: unknown;
  query?: unknown;
}

/** The driver's own object behind a promise wrapper, or the object itself. */
export function coreOf(db: Wrapper): object {
  if (typeof db.pool?.getConnection === 'function') return db.pool;
  if (typeof db.connection?.query === 'function') return db.connection;
  return db;
}

/** True for a `mysql2` connection, pool or pool cluster of either API. */
export function isMysql2(db: object): boolean {
  const core = coreOf(db) as Wrapper & { getConnection?: unknown };
  if (typeof core.query === 'function') return typeof core.execute === 'function';
  return typeof core.getConnection === 'function' && 'of' in core;
}
