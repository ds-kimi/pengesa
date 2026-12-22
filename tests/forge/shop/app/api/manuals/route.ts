import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fail } from '@/lib/http';

export async function GET(request: Request) {
  const file = new URL(request.url).searchParams.get('file') ?? '';
  const text = await readFile(join(process.cwd(), 'storage', file), 'utf8').catch(() => undefined);
  return text === undefined ? fail(404, 'no such manual') : new Response(text);
}
