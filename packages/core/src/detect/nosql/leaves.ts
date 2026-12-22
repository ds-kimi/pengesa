/** A text as a schema with `trim` and `lowercase` or `uppercase` leaves it, case aside. */
export const folded = (text: string): string => text.trim().toLowerCase();

/** A constant of an operand: whether one of the values a client sent became it. `sent` holds them as sent and `folded`. */
export type Leaf = (sent: ReadonlySet<string>) => boolean;

/** An operand is not a document: past this depth it is not read. */
const MAX_DEPTH = 16;

/** A value JSON can hold: what a request is able to put in a filter. */
function isPlain(operand: object): boolean {
  const proto = Object.getPrototypeOf(operand);
  return proto === Object.prototype || proto === null || Array.isArray(operand);
}

// What a schema (Mongoose) reads as each boolean.
const BOOLEANS = { true: ['true', '1', 'yes'], false: ['false', '0', 'no'] };

function some(sent: ReadonlySet<string>, same: (value: string) => boolean): boolean {
  for (const value of sent) if (value.trim() && same(value)) return true;
  return false;
}

/**
 * A schema casts what the client sent before the driver sees it: `1.0` is
 * then 1, a date in text a `Date`, 24 hex digits an `ObjectId`. Such a
 * constant counts as sent when a sent value casts to the same one, the
 * numbers and binary data of BSON (`Decimal128`, `Long`) by their text. Any other
 * `Date`, `ObjectId` or instance was built by the application: `{ expires:
 * { $gt: new Date() } }`, which every session store sends, is not the
 * request's own `$gt`.
 */
function leafOf(constant: string | number | bigint | boolean | object): Leaf {
  if (typeof constant === 'string')
    return (sent) => sent.has(constant) || sent.has(folded(constant));
  if (typeof constant === 'boolean')
    return (sent) => BOOLEANS[`${constant}`].some((text) => sent.has(text));
  if (constant instanceof RegExp) return (sent) => sent.has(constant.source);
  if (constant instanceof Date) {
    const time = constant.getTime();
    return (sent) => some(sent, (v) => time === Date.parse(v) || time === Number(v));
  }
  if (typeof constant === 'object') {
    const hex = (constant as { toHexString?: unknown }).toHexString;
    const id = typeof hex === 'function' ? String(hex.call(constant)).toLowerCase() : undefined;
    if (id !== undefined) return (sent) => some(sent, (v) => v.toLowerCase() === id);
    const text = '_bsontype' in constant ? String(constant) : undefined;
    return (sent) =>
      text !== undefined && some(sent, (v) => v === text || Number(v) === Number(text));
  }
  const truth = constant === 1 ? 'true' : constant === 0 ? 'false' : String(constant);
  return (sent) =>
    sent.has(String(constant)) ||
    sent.has(truth) ||
    some(sent, (v) => Number(v) === Number(constant));
}

/** Constants below `operand`; `null` holds nothing to compare and is not one. */
export function leaves(operand: unknown, out: Leaf[] = [], depth = 0): Leaf[] {
  if (operand === null || operand === undefined || typeof operand === 'symbol') return out;
  if (typeof operand !== 'object' || operand instanceof RegExp || !isPlain(operand)) {
    if (typeof operand !== 'function') out.push(leafOf(operand));
  } else if (depth < MAX_DEPTH)
    for (const child of Object.values(operand)) leaves(child, out, depth + 1);
  return out;
}
