let seed: number | undefined;

/**
 * A number that stands for `text` in a count. The text itself is not kept:
 * it comes from a client, and a piece of a request body keeps the whole
 * body in memory. The seed differs in each process, so nobody can prepare
 * different values that count as one.
 */
export function digest(text: string): number {
  // Not at load time: a Worker has no random numbers outside a request.
  seed ??= Math.floor(Math.random() * 0x1_0000_0000);
  let a = 0xdeadbeef ^ seed;
  let b = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}
