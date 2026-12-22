import { json } from '../../support/project.ts';
import type { Fixture } from './fixture.ts';

/** App Router, server actions, an API route of the old kind, a proxy, Prisma behind a barrel file. */
export const NEXT: Fixture = {
  files: {
    'package.json': json({
      name: 'shop',
      dependencies: { next: '16.0.0', '@prisma/client': '7.0.0', pg: '8.0.0' },
    }),
    'tsconfig.json': `{
      // comments and trailing commas are allowed here
      "compilerOptions": { "paths": { "@/*": ["./src/*"], }, },
    }`,
    'src/proxy.ts': `import { auth } from '@/lib/session';
export function proxy(request: Request) { return auth(request); }
export const config = { matcher: ['/account/:path*', '/api/orders/:path*'] };`,
    'src/lib/session.ts': `import { cookies } from 'next/headers';
export async function auth(request?: Request): Promise<{ id: string } | null> {
  return (await cookies()).get('id') ? { id: '1' } : null;
}`,
    'src/lib/db.ts': `import { PrismaClient } from '@prisma/client';
const holder = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = holder.prisma ?? new PrismaClient();`,
    'src/lib/sql.ts': `import { Pool } from 'pg';
const pool = new Pool();
export default { query: (text: string, values?: unknown[]) => pool.query(text, values), pool };`,
    'src/data/index.ts': `export * from './invoices';
export { searchProducts as search } from './products';`,
    'src/data/invoices.ts': `import { prisma } from '@/lib/db';
export const findInvoice = async (id: string) => prisma.invoice.findUnique({ where: { id } });
export const neverUsed = async () => prisma.invoice.deleteMany();`,
    'src/data/products.ts': `import sql from '@/lib/sql';
// A comment with a brace { and a quote ' that must not matter.
export function searchProducts(q: string): Promise<{ rows: unknown[] }> {
  return sql.pool.query(\`SELECT * FROM products WHERE name LIKE '%\${q}%'\`);
}`,
    'src/app/(shop)/api/invoices/[id]/route.ts': `import { auth } from '@/lib/session';
import { findInvoice } from '@/data';
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await auth())) return new Response(null, { status: 401 });
  return Response.json(await findInvoice((await params).id));
}
const remove = async () => { await fetch('https://billing.test/void'); };
export { remove as DELETE };`,
    'src/app/api/search/route.ts': `import { search } from '@/data';
export const GET = async (request: Request) => Response.json(await search(new URL(request.url).search));`,
    'src/app/api/auth/[...all]/route.ts': `import { handlers } from 'some-auth';
export const { GET, POST } = handlers;`,
    'src/app/api/health/route.ts': `export function GET() { return new Response('ok'); }`,
    'src/app/actions.ts': `'use server';
import { execFile } from 'node:child_process';
import { prisma } from '@/lib/db';
export async function rename(id: string, name: string) {
  await prisma.product.update({ where: { id }, data: { name } });
}
export const convert = async (file: string) => execFile('convert', [file]);`,
    'src/app/products/[id]/page.tsx': `import { prisma } from '@/lib/db';
import { Buy } from './buy';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  async function addNote(form: FormData) {
    'use server';
    await prisma.note.create({ data: { id, text: String(form.get('text')) } });
  }
  return <main>
    <p>It's a product</p><Buy id={id} /><b>{id}</b>
    <form action={addNote}><input name="text" /></form>
  </main>;
}`,
    'src/app/products/[id]/buy.tsx': `'use client';
export function Buy({ id }: { id: string }) {
  return <button onClick={() => fetch('/api/buy?id=' + id)}>Buy</button>;
}`,
    'pages/api/legacy/[id].ts': `import { readFile } from 'fs/promises';
export default async function handler(req: any, res: any) { res.end(await readFile('data/' + req.query.id)); }`,
  },
  key: {
    'GET /api/invoices/:id': ['sql prisma.invoice.findUnique', 'check auth'],
    'DELETE /api/invoices/:id': ['outbound fetch'],
    'GET /api/search': ['sql sql.pool.query built'],
    'GET /api/auth/*': [],
    'POST /api/auth/*': [],
    'GET /api/health': [],
    'action rename': ['sql prisma.product.update'],
    'action convert': ['shell execFile'],
    'action addNote': ['sql prisma.note.create'],
    'GET /products/:id': ['sql prisma.note.create'],
    'ANY /api/legacy/:id': ['file readFile'],
  },
};
