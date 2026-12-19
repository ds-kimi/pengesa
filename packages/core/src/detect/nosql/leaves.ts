/** `undefined` stands for a constant no request can hold. */
export type Leaf = string | undefined;

/** An operand is not a document: past this depth it is not read. */
const MAX_DEPTH = 16;

/** A value JSON can hold: what a request is able to put in a filter. */
function isPlain(operand: object): boolean {
  const proto = Object.getPrototypeOf(operand);
  return proto === Object.prototype || proto === null || Array.isArray(operand);
}

/**
 * Constants below `operand`, as the strings a request would hold them as.
 * A `Date`, an `ObjectId` or any other instance is `undefined`: no request
 * value is one, so an operand that holds one was built by the application.
 * Without it `{ expires: { $gt: new Date() } }`, which every session store
 * sends, has no constant to compare and passed for the request's own `$gt`.
 */
export function leaves(operand: unknown, out: Leaf[] = [], depth = 0): Leaf[] {
  if (typeof operand === 'string') out.push(operand);
  else if (typeof operand === 'number' || typeof operand === 'boolean') out.push(String(operand));
  else if (operand instanceof RegExp) out.push(operand.source);
  else if (operand && typeof operand === 'object' && depth < MAX_DEPTH) {
    if (!isPlain(operand)) out.push(undefined);
    else for (const child of Object.values(operand)) leaves(child, out, depth + 1);
  }
  return out;
}
