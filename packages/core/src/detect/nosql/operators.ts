import type { UserValue } from '../../request/body/types.ts';

// MongoDB query and update operators an attacker gains from sending them.
// `$ref`, `$id`, `$db`, `$schema` and the like are data, not operators, and
// stay out: JSON Schema and DBRef documents are ordinary request bodies.
// https://www.mongodb.com/docs/manual/reference/operator/query/
const OPERATORS = new Set(
  `eq ne gt gte lt lte in nin exists type regex options where expr function accumulator
   or and not nor all elemMatch size mod bitsAllClear bitsAllSet bitsAnyClear bitsAnySet sampleRate alwaysTrue text search jsonSchema comment
   set unset inc mul rename push pull pullAll addToSet pop min max currentDate setOnInsert
   addFields replaceRoot replaceWith project bit match group facet
   lookup merge out unionWith graphLookup`.split(/\s+/),
);

/**
 * True for `$ne`, `$where` and the other operators; false for `$schema`. The
 * server also takes its own `$_internalExprGt` and the like from a client.
 */
export function isOperator(key: string): boolean {
  return key[0] === '$' && (OPERATORS.has(key.slice(1)) || key.startsWith('$_internal'));
}

/**
 * The operators a request value carries in its name: `password.$ne` from a
 * JSON body, `password[$ne]` from a query string or a form.
 */
export function operatorsIn(value: UserValue): string[] {
  if (!value.key.includes('$')) return [];
  return value.key.split(/[.[\]]+/).filter(isOperator);
}

// Those that stand where a filter has the name of a field.
const IN_PLACE_OF_FIELD: ReadonlySet<string> = new Set([
  ...['$where', '$expr', '$comment', '$jsonSchema', '$text', '$alwaysTrue', '$sampleRate'],
  ...['$and', '$or', '$nor'],
]);

/**
 * True when a value is itself such an operator, for `{ [field]: value }`
 * with the field from the request too: `{ $comment: 'x' }` matches every
 * document. The others are left alone, because a filter form that sends
 * `$gt` as a value is one the application wrote.
 */
export function namesOperator(value: UserValue, operator: string): boolean {
  return value.value === operator && IN_PLACE_OF_FIELD.has(operator);
}

/** Operators that take JavaScript source as their operand. */
export const CODE_OPERATORS: ReadonlySet<string> = new Set(['$where', '$function', '$accumulator']);
