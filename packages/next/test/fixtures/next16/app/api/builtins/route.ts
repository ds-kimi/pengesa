import { execSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

// One route per builtin sink, each written the unsafe way on purpose: the
// request value goes into a command line, a file path and a URL untouched.
const SINKS: Record<string, (value: string) => Promise<string> | string> = {
  exec: (value) => execSync(`echo ${value}`).toString(),
  read: (value) => readFile(join(process.cwd(), 'data', value), 'utf8'),
  fetch: async (value) => (await fetch(value)).text(),
};

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const sink = SINKS[params.get('sink') ?? ''];
  if (!sink) return Response.json({ error: 'unknown sink' }, { status: 400 });
  return Response.json({ out: await sink(params.get('v') ?? '') });
}
