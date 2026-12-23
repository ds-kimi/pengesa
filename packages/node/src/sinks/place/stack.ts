import { fileURLToPath } from 'node:url';

/** A place in the code that runs: a line of the file Node loaded, counted from 1. */
export interface Frame {
  file: string;
  line: number;
  column: number;
}

/** Enough to get out of a driver and an ORM, and to the callers of the code that used them. */
const DEPTH = 60;

const PLACE = /^at (?:.*? \()?(?:async )?((?:file:\/\/|\/|[A-Za-z]:[\\/]).*):(\d+):(\d+)\)?$/;
/** Node itself, a builtin such as `Array.map`, and the entries of `Promise.all`. */
const BUILTIN = /[( ]node:|\((?:<anonymous>|native|index \d+)\)$/;

/**
 * The stack as text, not as call sites: only the text went through what
 * translates the places of a loader (`tsx`, `ts-node`, a test runner), and a
 * call site of theirs has the line of code nobody wrote.
 */
export function stackText(): string | undefined {
  const before = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const canSet = before?.writable === true;
  if (canSet) Error.stackTraceLimit = DEPTH;
  try {
    const { stack } = new Error('place');
    return typeof stack === 'string' ? stack : undefined;
  } finally {
    if (canSet) Error.stackTraceLimit = before.value;
  }
}

/** One line of a stack: `builtin` is to be passed over, `undefined` could be anybody's code. */
export function frameOf(text: string): Frame | 'builtin' | undefined {
  const line = text.trim();
  if (BUILTIN.test(line)) return 'builtin';
  const [, path, row, column] = PLACE.exec(line) ?? [];
  // Code made by `eval` is told as the place of the `eval` and a line in the text it was given.
  if (!path || path.includes(', <anonymous>')) return undefined;
  const file = path.startsWith('file:') ? fileURLToPath(path) : path;
  return { file, line: Number(row), column: Number(column) };
}
