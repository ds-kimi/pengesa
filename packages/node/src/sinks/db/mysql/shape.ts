/** True for a classic `mysql` connection, pool or cluster: `mysql2` ones have `execute`. */
export function isMysql(db: object): boolean {
  const { query, execute, escapeId, getConnection, of } = db as Record<string, unknown>;
  if (typeof execute === 'function') return false;
  if (typeof query === 'function') return typeof escapeId === 'function';
  return typeof getConnection === 'function' && typeof of === 'function';
}
