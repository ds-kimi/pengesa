import { isSensitiveKey, MASK } from '../../../events/mask.ts';

/** A field the client sent, under the name it was looked for. */
export interface SentField {
  name: string;
  value: string | undefined;
}

/** What a text holds when it is JSON: a field of a form often is, and is parsed by hand. */
function unpacked(value: unknown): unknown {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

/** A field, and its place among those of the same source. */
interface Placed {
  at: number;
  value: unknown;
}

/** Every trap and every list of fields asks about the same few objects. */
const walked = new WeakMap<object, ReadonlyMap<string, Placed>>();

/**
 * The first field of each name in `source`, at any depth. The parts of a
 * name are read one by one, as form parsers and `$set` do: `user[role]`
 * and `user.role` hold `role`. Not recursive: a client chooses the depth.
 */
function walk(source: unknown): ReadonlyMap<string, Placed> {
  const found = new Map<string, Placed>();
  const nodes = [source];
  for (const raw of nodes) {
    const node = unpacked(raw);
    if (typeof node !== 'object' || node === null) continue;
    const isList = Array.isArray(node);
    for (const [key, value] of Object.entries(node)) {
      for (const part of isList ? [] : key.toLowerCase().split(/[[\].]+/))
        if (!found.has(part)) found.set(part, { at: found.size, value });
      if (typeof value === 'string' || (typeof value === 'object' && value !== null))
        nodes.push(value);
    }
  }
  return found;
}

function fieldsOf(source: unknown): ReadonlyMap<string, Placed> {
  if (typeof source !== 'object' || source === null) return walk(source);
  const known = walked.get(source) ?? walk(source);
  walked.set(source, known);
  return known;
}

/** The first field whose name is in `names`, in the first source that has one. */
export function sentField(
  sources: readonly unknown[],
  names: ReadonlySet<string>,
): SentField | undefined {
  for (const source of sources) {
    const fields = fieldsOf(source);
    let first: (Placed & { name: string }) | undefined;
    for (const name of names) {
      const field = fields.get(name);
      if (field && (!first || field.at < first.at)) first = { ...field, name };
    }
    if (!first) continue;
    const { name, value } = first;
    if (typeof value === 'object' && value !== null) return { name, value: undefined };
    // The event names no field for it, so nothing later would know that it is one to hide.
    return { name, value: isSensitiveKey(name) ? MASK : String(value) };
  }
  return undefined;
}
