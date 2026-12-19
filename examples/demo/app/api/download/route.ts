import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Vulnerable on purpose: the file name is joined to the folder unchecked,
// so `../` walks out of it.
export async function GET(request: Request) {
  const file = new URL(request.url).searchParams.get('file') ?? '';
  const text = await readFile(join(process.cwd(), 'invoices', file), 'utf8');
  return new Response(text, { headers: { 'content-type': 'text/plain' } });
}
