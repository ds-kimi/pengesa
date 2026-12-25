import { checkTenantSql, type PengesaConfig, type Rule, SINK_RULES } from '@pengesa/core';
import { judge } from '../../../replay/judge.ts';
import type { ReplayCase } from '../../../replay/load.ts';
import type { Move } from './moves/moves.ts';
import { sinksOf } from './sinks.ts';

export interface BuiltIn {
  rules: readonly Rule[];
  /** Tenant isolation as the app set it up. With `setting` it needs a connection, and a case has none. */
  tenant: PengesaConfig['tenant'];
}

const lower = (names: readonly string[] | undefined) => names?.map((name) => name.toLowerCase());

function breaksTenant({ made, tenant }: Move, config: BuiltIn['tenant']): boolean {
  if (made?.kind !== 'sql' || !config?.column || tenant === undefined) return false;
  const { text, dialect, values } = made.call;
  const problem = checkTenantSql(text, {
    dialect,
    values,
    tenant,
    column: config.column.toLowerCase(),
    tables: lower(config.tables),
    ignore: lower(config.ignore) ?? [],
  });
  return problem?.sure === true;
}

/**
 * The built-in rule that refuses one of `moves` when every one of them is
 * in block mode, or undefined when they all go through. Jobs are left
 * out: with no request there is no value to compare a call with.
 */
export async function refusedBy(
  moves: readonly Move[],
  { rules, tenant }: BuiltIn,
): Promise<string | undefined> {
  const ids = [...rules, ...Object.values(SINK_RULES)].map(({ id }) => id);
  const block = Object.fromEntries(ids.map((id) => [id, 'block' as const]));
  const cases = moves
    .filter(({ job }) => !job)
    .flatMap((move): ReplayCase[] => {
      const { request } = move;
      const sinks = sinksOf(move).map((sink) => ({ id: 'case', request, sink }));
      return sinks.length ? sinks : [{ id: 'case', request }];
    });
  const verdicts = await judge(cases, { mode: 'block', rules: block }, rules);
  const refused = verdicts.find(({ request, sink }) => request === 'block' || sink === 'block');
  if (refused) return refused.request === 'block' ? refused.requestRule : refused.sinkRule;
  return moves.some((move) => breaksTenant(move, tenant)) ? SINK_RULES.tenant.id : undefined;
}
