/**
 * Undoes the client's mask on `bytes` in place. `at` is how far into the
 * frame's payload `bytes` starts, since a payload can arrive over several
 * reads and the mask runs on across them.
 */
export function unmask(bytes: Buffer, mask: Buffer, at: number): void {
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = (bytes[i] as number) ^ (mask[(at + i) & 3] as number);
  }
}
