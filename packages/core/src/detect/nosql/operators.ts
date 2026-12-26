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

/** The values that supply each operator, by its name. */
export interface Supplied {
  /** Those with the operator in the name of their field. */
  named: ReadonlyMap<string, readonly UserValue[]>;
  /**
   * The first that is itself such an operator, for `{ [field]: value }` with
   * the field from the request too: `{ $comment: 'x' }` matches every
   * document. The others are left alone, because a filter form that sends
   * `$gt` as a value is one the application wrote.
   */
  sent: ReadonlyMap<string, UserValue>;
}

// Asked for each operator of a call: a bulk write has one in each of its rows.
const supplied = new WeakMap<readonly UserValue[], Supplied>();

export function suppliedIn(values: readonly UserValue[]): Supplied {
  const known = supplied.get(values);
  if (known) return known;
  const named = new Map<string, UserValue[]>();
  const sent = new Map<string, UserValue>();
  for (const value of values) {
    for (const operator of new Set(operatorsIn(value))) {
      const list = named.get(operator);
      if (list) list.push(value);
      else named.set(operator, [value]);
    }
    if (IN_PLACE_OF_FIELD.has(value.value) && !sent.has(value.value)) sent.set(value.value, value);
  }
  supplied.set(values, { named, sent });
  return { named, sent };
}

/** Operators that take JavaScript source as their operand. */
export const CODE_OPERATORS: ReadonlySet<string> = new Set(['$where', '$function', '$accumulator']);
