import {
  checkedTables,
  type QueryValues,
  type ResolvedTenant,
  type Statement,
} from '@pengesa/core';
import { lookLater } from '../ask/look.ts';
import { type Database, databaseOf } from '../note/database.ts';
import { noteSwitches } from '../note/switches.ts';
import { factsOf, type Problem, roleProblem } from './problems.ts';
import { tableProblem } from './table.ts';

/** Names kept of the tables a database is used for. */
const MOST = 500;

/** Notes what a text sent on `client` says of its role and its schemas. */
export function noteText(
  client: object,
  statements: readonly Statement[],
  values: QueryValues,
): void {
  const database = databaseOf(client);
  if (database) noteSwitches(database, statements, values);
}

/** One that is not sure is told once. */
function isNews({ told }: Database, { sure, reason }: Problem): boolean {
  if (sure) return true;
  if (told.has(reason)) return false;
  told.add(reason);
  return true;
}

/**
 * What is known to leave the tables of a query unprotected. Nothing before the
 * database answered, which this asks for: it says so to `doctor` alone.
 */
export function checkProtection(
  client: object,
  statements: readonly Statement[],
  tenant: ResolvedTenant,
): Problem | undefined {
  const refs = statements.flatMap(({ lexemes }) => checkedTables(lexemes, tenant));
  const database = refs.length ? databaseOf(client) : undefined;
  if (!database) return undefined;
  for (const ref of refs) if (database.used.size < MOST) database.used.set(ref.path, ref);
  const found = refs.map((ref) => factsOf(database, ref));
  const problems = [
    roleProblem(database),
    ...found.map((table) => table && tableProblem(database, table, tenant)),
  ].filter((problem) => problem !== undefined);
  // A table made since, or one that was repaired: the answer may be another now.
  const isNew = refs.some(({ path }, i) => !found[i] && !database.absent.has(path));
  if (problems.length || isNew) lookLater(database);
  return problems.find(({ sure }) => sure) ?? problems.find((problem) => isNews(database, problem));
}
