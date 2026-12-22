import {
  type Finding,
  type QueryValues,
  queryShape,
  type SqlCall,
  type SqlCheckOptions,
  tablesIn,
} from '@pengesa/core';
import type { RequestContext } from '../../context/context.ts';
import { getRuntime } from '../../runtime/runtime.ts';
import { detectCall } from '../call.ts';
import { detectedOf, outside } from '../state.ts';

/** The query as detectors see it; its shape and tables are read when asked for. */
function sqlCall(text: string, values: QueryValues, options: SqlCheckOptions): SqlCall {
  const { dialect = 'postgres' } = options;
  let shape: { value: string | undefined } | undefined;
  let tables: string[] | undefined;
  return {
    dialect,
    text,
    values,
    get shape() {
      shape ??= { value: queryShape(text, dialect, options) };
      return shape.value;
    },
    get tables() {
      tables ??= tablesIn(text, dialect);
      return tables;
    },
  };
}

function valueList(values: QueryValues): readonly unknown[] {
  return Array.isArray(values) ? values : Object.values(values ?? {});
}

/**
 * Runs the `sql` detectors on a query. A pool hands the same query and the
 * same list of values on to its client: that is one call, and gets the
 * answer it already had. The list is compared by content too, since an
 * application may fill one list again and again.
 */
export function detectSql(
  context: RequestContext | undefined,
  sql: string,
  hook: string,
  options: SqlCheckOptions,
  values: QueryValues,
): Finding | undefined {
  if (!getRuntime()?.detectors) return undefined;
  const detected = detectedOf(context ?? outside());
  const list = valueList(values);
  const last = detected.query;
  if (last && last.sql === sql && last.values === values) {
    const { copy } = last;
    if (copy.length === list.length && copy.every((v, i) => Object.is(v, list[i])))
      return last.found;
  }
  const found = detectCall(context, 'sql', hook, () => sqlCall(sql, values, options));
  detected.query = { sql, values, copy: [...list], found };
  return found;
}
