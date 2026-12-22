import { queryShape, type SqlCheckOptions } from '../../detect/sql/index.ts';
import { type QueryValues, tablesIn } from '../../detect/tenant/index.ts';
import type { SqlCall } from '../types.ts';

/** The query as detectors see it; its shape and tables are read when asked for. */
export function sqlCall(text: string, values: QueryValues, options: SqlCheckOptions): SqlCall {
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
