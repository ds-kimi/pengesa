/**
 * True when two readings of a field agree. Node 22 and 24 run out of stack
 * on a list a few thousand levels deep: thrown here, it would let the
 * request past every detector that reads the body.
 */
export function agree(a: unknown, b: unknown): boolean {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}
