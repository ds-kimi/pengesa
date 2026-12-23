import type { UserValue } from '../../../request/body/types.ts';
import type { FieldOperator } from './operators.ts';

/** One place of a request that holds an operator under the name of its field. */
export interface Sent {
  /** The names above the field: `['body', 'user']`. */
  above: readonly string[];
  /** The value that named the operator. */
  value: UserValue;
}

/** `password[not]`, of a form or a query string, and `password.not`, of JSON. */
const namesOf = (key: string): string[] => key.split(/[.[\]]+/).filter(Boolean);

/** True when a constant is one that these texts became with nobody converting them. */
function isSent(constant: unknown, texts: ReadonlySet<string>, typed: boolean): boolean {
  if (constant === null || constant === undefined) return true;
  if (typeof constant === 'string') return texts.has(constant);
  // A form only holds text: the application made the number, so it read the value.
  if (typeof constant === 'number' || typeof constant === 'boolean')
    return typed && texts.has(String(constant));
  if (typeof constant !== 'object') return false;
  const proto = Object.getPrototypeOf(constant);
  const plain = proto === Object.prototype || proto === null || Array.isArray(constant);
  return plain && Object.values(constant).every((one) => isSent(one, texts, typed));
}

/** Where `names` has the field with the operator below it, or with `{}` for no operator; else -1. */
function placeIn(names: string[], field: string, operator: string, value: UserValue): number {
  if (!operator) return value.empty && names.at(-1) === field ? names.length - 1 : -1;
  return names.findIndex((name, i) => name === field && names[i + 1] === operator);
}

interface Place extends Sent {
  texts: Set<string>;
  typed: boolean;
}

/**
 * Where the request holds this operator, under this field, with every
 * constant of the operand below it. Operators of Prisma are ordinary words:
 * a request with `contains` in it says nothing, one with `name.contains`
 * and the very text of the filter does.
 */
export function placesOf(
  { field, operator, operand }: FieldOperator,
  values: readonly UserValue[],
): Sent[] {
  const places = new Map<string, Place>();
  for (const value of values) {
    if (!value.key.includes(operator)) continue;
    const names = namesOf(value.key);
    const at = placeIn(names, field, operator, value);
    if (at < 0) continue;
    const above = names.slice(0, at);
    const id = `${value.source} ${above.join('.')}`;
    const place = places.get(id) ?? { above, value, texts: new Set(), typed: true };
    if (!value.isKey) place.texts.add(value.value);
    if (value.key.includes('[')) place.typed = false;
    places.set(id, place);
  }
  return [...places.values()].filter(({ texts, typed }) => isSent(operand, texts, typed));
}
