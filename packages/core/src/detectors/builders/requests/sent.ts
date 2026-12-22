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

/**
 * The first field whose name is in `names`, at any depth. The parts of a
 * name are read one by one, as form parsers and `$set` do: `user[role]`
 * and `user.role` hold `role`. Not recursive: a client chooses the depth.
 */
export function sentField(
  sources: readonly unknown[],
  names: ReadonlySet<string>,
): SentField | undefined {
  const nodes = [...sources];
  for (const raw of nodes) {
    const node = unpacked(raw);
    if (typeof node !== 'object' || node === null) continue;
    for (const [key, value] of Object.entries(node)) {
      const parts = Array.isArray(node) ? [] : key.toLowerCase().split(/[[\].]+/);
      const name = parts.find((part) => names.has(part));
      const deeper = typeof value === 'object' && value !== null;
      if (name !== undefined) return { name, value: deeper ? undefined : String(value) };
      if (deeper || typeof value === 'string') nodes.push(value);
    }
  }
  return undefined;
}
