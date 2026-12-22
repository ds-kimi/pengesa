import type { SqlDialect } from '../sql/inject.ts';
import { checkInsert, type TenantProblem } from './insert/insert.ts';
import { splitTop } from './lex/groups.ts';
import { type Lexeme, lexemesOf } from './lex/lexemes.ts';
import { isPunct, isWord } from './lex/scope.ts';
import type { TableRef } from './tables/name.ts';
import { tableRefs } from './tables/refs.ts';
import { matchValue, type QueryValues, type ValueMatch } from './value.ts';
import { type Conditions, tenantConditions } from './where.ts';

/** What the tenant check of one query needs to know. */
export interface TenantSqlCheck {
  dialect: SqlDialect;
  /** The tenant of the request, set with `setTenant`. */
  tenant: string;
  /** Lower-case name of the tenant column. */
  column: string;
  /** Lower-case names of the tables to check; every table when absent. */
  tables?: readonly string[] | undefined;
  /** Lower-case names of tables never checked. */
  ignore?: readonly string[] | undefined;
  /** What `tenant` is, for the reasons; `tenant` when absent. */
  who?: string;
  /** The values bound to the query, when the driver passes them with it. */
  values?: QueryValues;
}

const SET_OPERATORS = ['union', 'intersect', 'except'];

/** True when the statement nests a query or combines several. */
function isComplex(lexemes: readonly Lexeme[]): boolean {
  return lexemes.some((l, i) => {
    const next = lexemes[i + 1];
    if (isPunct(l, '(') && (isWord(next, 'select') || isWord(next, 'with'))) return true;
    return l.kind === 'word' && SET_OPERATORS.includes(l.text);
  });
}

/** Whether the tests on the tenant column hold for every row of `ref`. */
function coverage(
  ref: TableRef,
  single: boolean,
  conditions: Conditions,
  check: TenantSqlCheck,
): TenantProblem | undefined {
  const own = (q: string | undefined) => (q === undefined ? single : q === (ref.alias ?? ref.name));
  const matches = new Set<ValueMatch | 'unread'>();
  for (const condition of conditions.found)
    if (own(condition.qualifier) && ref.at >= condition.filters[0] && ref.at < condition.filters[1])
      matches.add(
        condition.value ? matchValue(condition.value, check.tenant, check.values) : 'unread',
      );
  if (matches.has('same') || matches.has('unbound')) return undefined;
  const where = `${ref.name}.${check.column}`;
  if (matches.has('other'))
    return { sure: true, reason: `${where} is compared with another ${check.who ?? 'tenant'}` };
  if (matches.has('missing'))
    return { sure: false, reason: `the value compared with ${where} is not bound` };
  if (matches.has('unread'))
    return { sure: false, reason: `${where} is compared with an expression` };
  const ambiguous = !single && conditions.found.some((c) => c.qualifier === undefined);
  const reason = `no filter on ${where}`;
  return conditions.or || ambiguous ? { sure: false, reason } : { sure: true, reason };
}

function statementProblem(
  lexemes: readonly Lexeme[],
  check: TenantSqlCheck,
): TenantProblem | undefined {
  const { refs, derived } = tableRefs(lexemes);
  const listed = refs.filter(
    (r) => (check.tables?.includes(r.name) ?? true) && !check.ignore?.includes(r.name),
  );
  if (!listed.length) return undefined;
  const first = lexemes[0]?.kind === 'word' ? lexemes[0].text : '';
  if (first === 'with' || derived || isComplex(lexemes))
    return { sure: false, reason: 'the query holds a subquery, a CTE or a set operation' };
  if (first === 'merge') return { sure: false, reason: 'the query is a MERGE' };
  if (first === 'insert' || first === 'replace') return checkInsert(lexemes, check);
  if (first !== 'select' && first !== 'update' && first !== 'delete') return undefined;
  const conditions = tenantConditions(lexemes, check.column);
  for (const ref of listed) {
    const problem = coverage(ref, refs.length === 1, conditions, check);
    if (problem) return problem;
  }
  return undefined;
}

/**
 * Checks that a query only reaches the rows of the request's tenant: each
 * SELECT, UPDATE or DELETE on a checked table filters it with
 * `column = tenant` at the top level of its WHERE or ON clauses, and each
 * INSERT sets the column to the tenant. Returns the first problem, `sure`
 * false when the query is too complex to read (subqueries, CTEs, OR, MERGE).
 */
export function checkTenantSql(sql: string, check: TenantSqlCheck): TenantProblem | undefined {
  const statements = splitTop(lexemesOf(sql, check.dialect), (l) => isPunct(l, ';'));
  for (const statement of statements) {
    const problem = statement.length ? statementProblem(statement, check) : undefined;
    if (problem) return problem;
  }
  return undefined;
}
