import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import type { TestApp } from '../app.ts';
import { param } from '../app.ts';
import type { Handler } from '../server.ts';

/** Calls made on purpose with a value of the request, each on a line that ends in `// at <name>`. */
export type Planted = Record<string, (value: string) => unknown>;

export interface Seen {
  name: string;
  expected: string;
  at: string | undefined;
}

/** `file:line` of each planted call, read from the file they are in. */
export function linesOf(file: string): Map<string, string> {
  const name = relative(process.cwd(), file).replaceAll('\\', '/');
  const lines = readFileSync(file, 'utf8').split('\n');
  return new Map(
    lines.flatMap((line, i) => {
      const [, call] = /\/\/ at ([\w-]+)$/.exec(line) ?? [];
      return call ? [[call, `${name}:${i + 1}`] as const] : [];
    }),
  );
}

/** One route for each planted call. What the call answers does not matter. */
export function routesOf(planted: Planted): Record<string, Handler> {
  return Object.fromEntries(
    Object.entries(planted).map(([name, run]) => [
      `/${name}`,
      async (req, res) => {
        await Promise.resolve(run(param(req.url, 'v'))).catch(() => {});
        res.end();
      },
    ]),
  );
}

/** Attacks one planted call; the line it was planted on and the one the event names. */
export async function attack(
  app: TestApp,
  lines: Map<string, string>,
  name: string,
  value: string,
): Promise<Seen & { via: string[] | undefined }> {
  app.events.length = 0;
  await app.get(`/${name}?v=${encodeURIComponent(value)}`);
  const found = app.events.flatMap((event) => event.findings);
  const expected = lines.get(name);
  if (!found.length || !expected) throw new Error(`${name}: nothing was reported, or not planted`);
  const [first] = found;
  return { name, expected, at: first?.at, via: first?.via };
}
