import type { ResolvedTenant } from '@pengesa/core';
import { getRuntime } from '../../../runtime/runtime.ts';
import { allDatabases, type Database } from '../note/database.ts';
import { factsOf, type Problem, roleProblem } from './problems.ts';
import { tableProblem } from './table.ts';

/** What `pengesa doctor` says of the row-level security of one database. */
export interface ProtectionReport {
  /** The role of the app, once the database answered; absent when the app changes it. */
  role?: string;
  /** Tables that queries with a tenant used, and whose policies hold the app. */
  held: string[];
  problems: { reason: string; sure: boolean; repair?: string | undefined }[];
  /** What could not be verified, and why. */
  unverified: string[];
}

function whyNot({ pool, failure, facts, switchesRole }: Database, unknown: string[]): string[] {
  if (!facts) {
    if (!pool)
      return [
        'the queries go through a client made without a pool, and pengesa asks its question through a pool alone',
      ];
    return [
      failure
        ? `the catalog of the database gave no answer (${failure})`
        : 'no connection of the pool was free so far',
    ];
  }
  return [
    ...(switchesRole
      ? ['the app changes its role (SET ROLE), so whether the policies hold that role is not known']
      : []),
    ...(unknown.length
      ? [`not found in the database, or more than one of that name: ${unknown.join(', ')}`]
      : []),
  ];
}

function reportOf(database: Database, tenant: ResolvedTenant): ProtectionReport {
  const { facts, switchesRole } = database;
  const role = roleProblem(database);
  const problems: Problem[] = role ? [role] : [];
  const [held, unknown]: [string[], string[]] = [[], []];
  for (const ref of database.used.values()) {
    const table = factsOf(database, ref);
    const problem = table && tableProblem(database, table, tenant);
    if (problem) problems.push(problem);
    else if (!table) unknown.push(ref.path);
    else if (!role) held.push(ref.path);
  }
  return {
    ...(facts && !switchesRole && { role: facts.role }),
    held,
    // JSON leaves out a repair that is not there.
    problems,
    unverified: whyNot(database, unknown),
  };
}

/** One report for each database that queries with a tenant used; undefined without `tenant.setting`. */
export function protectionReport(): ProtectionReport[] | undefined {
  const tenant = getRuntime()?.config.tenant;
  if (!tenant?.setting) return undefined;
  const used = allDatabases().filter((database) => database.used.size);
  return used.map((database) => reportOf(database, tenant));
}
