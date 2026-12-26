import { readSync } from 'node:fs';

/**
 * How the bytes of a log are written. `node app.js > app.log` in Windows
 * PowerShell 5.1 saves UTF-16, and read as UTF-8 the log of an attack would
 * be a period without events.
 */
export function encodingOf(head: Buffer): 'utf16le' | 'utf8' {
  return head[0] === 0xff && head[1] === 0xfe ? 'utf16le' : 'utf8';
}

/** The same for an open file, which is read from its middle. */
export function encodingAt(fd: number): 'utf16le' | 'utf8' {
  const head = Buffer.alloc(2);
  readSync(fd, head, 0, 2, 0);
  return encodingOf(head);
}
