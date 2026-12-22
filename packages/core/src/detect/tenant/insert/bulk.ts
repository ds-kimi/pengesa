import type { ParamRef } from '../lex/params.ts';
import { matchValue } from '../value.ts';
import type { InsertCheck, TenantProblem } from './insert.ts';

/**
 * Checks `INSERT INTO t (columns) VALUES ?`, for which the drivers of MySQL
 * take a list of rows as one value: the cell of the tenant column in each.
 */
export function bulkProblem(
  param: ParamRef,
  index: number,
  { column, tenant, values }: InsertCheck,
): TenantProblem | undefined {
  if (values === undefined) return undefined;
  const rows = 'index' in param && Array.isArray(values) ? values[param.index] : undefined;
  if (!Array.isArray(rows)) return { sure: false, reason: 'the rows of the INSERT are not read' };
  const cell = { kind: 'param', text: '?', at: 0, param: { index } } as const;
  const other = rows.some((row) => !Array.isArray(row) || matchValue(cell, tenant, row) !== 'same');
  return other ? { sure: true, reason: `the INSERT sets another ${column}` } : undefined;
}
