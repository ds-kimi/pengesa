import { MAX_DEPTH, MAX_FIELDS, type UserValue } from './types.ts';

function join(path: string, key: string | number): string {
  return path ? `${path}.${key}` : String(key);
}

function walk(value: unknown, path: string, depth: number, out: UserValue[], limit: number): void {
  if (out.length >= limit || value === null || value === undefined) return;
  if (typeof value === 'string') {
    out.push({ source: 'body', key: path, value });
    return;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    out.push({ source: 'body', key: path, value: String(value) });
    return;
  }
  if (depth >= MAX_DEPTH || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) walk(value[i], join(path, i), depth + 1, out, limit);
    return;
  }
  for (const [k, v] of Object.entries(value)) {
    if (out.length >= limit) return;
    // Keys matter: `{"$where": ...}` and `{"__proto__": ...}` are attacks in the key.
    out.push({ source: 'body', key: join(path, k), value: k, isKey: true });
    walk(v, join(path, k), depth + 1, out, limit);
  }
}

/** Flattens parsed JSON into leaf values. Keys are user values too. */
export function flattenJson(root: unknown, out: UserValue[], limit: number = MAX_FIELDS): void {
  walk(root, '', 0, out, limit);
}
