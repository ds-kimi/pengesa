import { isReached, type Limit, MAX_FIELDS, type UserValue } from '../types.ts';

/** Past this length the start of a key path is all that is kept, so nesting cannot make it quadratic. */
const MAX_PATH = 256;

/** A container being walked: `keys` is undefined for an array. */
interface Frame {
  node: Record<string | number, unknown>;
  keys: string[] | undefined;
  at: number;
  path: string;
}

function join(path: string, key: string | number): string {
  // The last name stays: a check that reads `$ne` in the path must not lose it.
  return path ? `${path.slice(0, MAX_PATH)}.${key}` : String(key);
}

function frameOf(node: object, path: string): Frame {
  const keys = Array.isArray(node) ? undefined : Object.keys(node);
  return { node: node as Frame['node'], keys, at: 0, path };
}

function leaf(value: unknown, path: string, out: UserValue[]): void {
  if (typeof value === 'string') {
    out.push({ source: 'body', key: path, value });
    // The arguments of a React server action: a text that starts with `$` is sent with two.
    if (value.startsWith('$$')) out.push({ source: 'body', key: path, value: value.slice(1) });
  } else if (typeof value === 'number' || typeof value === 'boolean')
    out.push({ source: 'body', key: path, value: String(value) });
}

/** Takes the next child of `frame`: a leaf is written out, a container is entered. */
function step(frame: Frame, stack: Frame[], out: UserValue[]): void {
  const key = frame.keys ? (frame.keys[frame.at] as string) : frame.at;
  frame.at++;
  const child = frame.node[key];
  const path = join(frame.path, key);
  if (frame.keys) {
    // Keys matter: `{"$where": ...}` and `{"__proto__": ...}` are attacks in the key.
    const name: UserValue = { source: 'body', key: path, value: String(key), isKey: true };
    const isObject = child && typeof child === 'object' && !Array.isArray(child);
    if (isObject && !Object.keys(child).length) name.empty = true;
    out.push(name);
  }
  if (child && typeof child === 'object') stack.push(frameOf(child, path));
  else leaf(child, path, out);
}

/**
 * Flattens parsed JSON into leaf values, in document order. Keys are user
 * values too. The walk keeps its own stack: a value is found however deep
 * the client nested it, and only `limit` bounds the work.
 */
export function flattenJson(root: unknown, out: UserValue[], limit: Limit = MAX_FIELDS): void {
  const stack: Frame[] = [];
  if (root && typeof root === 'object') stack.push(frameOf(root, ''));
  else leaf(root, '', out);
  while (stack.length && !isReached(limit, out.length)) {
    const top = stack[stack.length - 1] as Frame;
    const size = top.keys ? top.keys.length : (top.node as unknown as unknown[]).length;
    if (top.at >= size) stack.pop();
    else step(top, stack, out);
  }
}
