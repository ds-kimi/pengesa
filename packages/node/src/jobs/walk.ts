import type { UserValue } from '@pengesa/core';

/** Past this length a key path stops growing, so nesting cannot make it quadratic. */
const MAX_PATH = 256;

const ROWS: ReadonlySet<unknown> = new Set(['RowDataPacket', 'TextRow', 'BinaryRow']);

/** A container being walked: its keys, the next one to take, and its path. */
interface Frame {
  node: Record<string | number, unknown>;
  keys: ReadonlyArray<string | number>;
  at: number;
  path: string;
}

/**
 * True for arrays and plain objects: rows, documents, a job's payload. A
 * class instance (a buffer, a date, a driver's handle) holds state the
 * application or a library built, not text a client stored, and walking it
 * would mark that state as client input.
 */
export function isContainer(value: unknown): value is object {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return true;
  const proto = Object.getPrototypeOf(value);
  // Another realm's Object.prototype also has a null prototype.
  if (proto === null || Object.getPrototypeOf(proto) === null) return true;
  // A row of `mysql` and of mysql2 1: a class, and nothing but the columns in it.
  return ROWS.has(proto.constructor?.name);
}

function frameOf(node: object, path: string): Frame {
  const keys = Array.isArray(node) ? [...node.keys()] : Object.keys(node);
  return { node: node as Frame['node'], keys, at: 0, path };
}

/** Writes out a value that is not a container, when it has text. */
function leaf(value: unknown, key: string, out: UserValue[]): void {
  if (typeof value === 'string') out.push({ source: 'stored', key, value });
  else if (typeof value === 'number' || typeof value === 'bigint')
    out.push({ source: 'stored', key, value: String(value) });
}

/**
 * Appends the text leaves of `root` to `out` as stored values, with their
 * key paths, until `out` holds `limit` values. Object keys are values too,
 * as in a JSON body: a stored document can carry an operator in a key.
 * Returns false when the walk stopped at the limit with values left.
 */
export function storedValues(root: unknown, out: UserValue[], limit: number): boolean {
  const seen = new WeakSet<object>();
  const stack: Frame[] = [];
  const enter = (node: object, path: string) => {
    seen.add(node);
    stack.push(frameOf(node, path));
  };
  if (isContainer(root)) enter(root, '');
  else leaf(root, '', out);
  while (stack.length) {
    if (out.length >= limit) return false;
    const top = stack[stack.length - 1] as Frame;
    if (top.at >= top.keys.length) {
      stack.pop();
      continue;
    }
    const key = top.keys[top.at++] as string | number;
    const grows = top.path && top.path.length <= MAX_PATH;
    const path = !top.path ? String(key) : grows ? `${top.path}.${key}` : top.path;
    const child = top.node[key];
    if (typeof key === 'string') out.push({ source: 'stored', key: path, value: key, isKey: true });
    if (!isContainer(child)) leaf(child, path, out);
    else if (!seen.has(child)) enter(child, path);
  }
  return true;
}
