/**
 * What a schema says of its models: for each field its type, which for a
 * relation is the name of another model.
 */
export type PrismaModels = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** The `where` of a call on `model`. */
export interface PrismaWhere {
  where: unknown;
  model: string;
  models: PrismaModels;
}

/** An operator on a text field, somewhere in the `where` of a call. */
export interface FieldOperator {
  field: string;
  /** Empty for a filter with no condition in it, `{}`, which matches every row. */
  operator: string;
  operand: unknown;
}

// Filters of Prisma that a text field takes. `equals` is not one of them: with
// a text it means the text itself. Those of numbers and dates are not looked at: a range from
// a client is ordinary there, and no text was expected.
// https://www.prisma.io/docs/orm/reference/prisma-client-reference#filter-conditions-and-operators
const OPERATORS: ReadonlySet<string> = new Set([
  ...['not', 'in', 'notIn', 'lt', 'lte', 'gt', 'gte'],
  ...['contains', 'startsWith', 'endsWith', 'search'],
  ...['has', 'hasEvery', 'hasSome', 'isEmpty', 'isSet'],
]);

const LOGICAL: ReadonlySet<string> = new Set(['AND', 'OR', 'NOT']);
const RELATION: ReadonlySet<string> = new Set(['some', 'every', 'none', 'is', 'isNot']);

/** A filter is not a document: past this depth it is not read. */
const MAX_DEPTH = 16;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * True for a condition nobody writes for a text. `equals` with an object
 * names a column, `{ _ref: 'password', _container: 'User' }`: compared with
 * itself, it is the same on every row.
 */
const isOperator = (operator: string, operand: unknown): boolean =>
  OPERATORS.has(operator) ||
  (operator === 'equals' && isObject(operand) && !Array.isArray(operand));

/** The operators on one text field; an instance (`Date`, a field reference) was made by the application. */
function onField(field: string, filter: Record<string, unknown>): FieldOperator[] {
  if (Array.isArray(filter)) return [];
  const all = Object.entries(filter)
    .filter(([, operand]) => operand !== undefined)
    .map(([operator, operand]) => ({ field, operator, operand }));
  if (!all.length) return [{ field, operator: '', operand: filter }];
  // How to compare, with nothing to compare: no condition either.
  if (all.every(({ operator }) => operator === 'mode')) return all;
  return all.filter(({ operator, operand }) => isOperator(operator, operand));
}

/** The operators on the text fields of a `where` on `model`, those of its relations included. */
export function prismaOperators(
  where: unknown,
  model: string,
  models: PrismaModels,
  depth = 0,
): FieldOperator[] {
  if (!isObject(where) || depth > MAX_DEPTH) return [];
  if (Array.isArray(where))
    return where.flatMap((w) => prismaOperators(w, model, models, depth + 1));
  const fields = Object.hasOwn(models, model) ? models[model] : undefined;
  return Object.entries(where).flatMap(([key, filter]) => {
    if (!isObject(filter)) return [];
    if (LOGICAL.has(key)) return prismaOperators(filter, model, models, depth + 1);
    const type = fields && Object.hasOwn(fields, key) ? fields[key] : undefined;
    if (type === 'String') return onField(key, filter);
    if (type === undefined || !Object.hasOwn(models, type)) return [];
    const inside = Object.entries(filter).map(([k, v]) => (RELATION.has(k) ? v : { [k]: v }));
    return prismaOperators(inside, type, models, depth + 1);
  });
}
