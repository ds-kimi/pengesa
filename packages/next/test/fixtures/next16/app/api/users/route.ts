import { usersNamedSafe, usersNamedUnsafe } from '@/lib/db';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const find = params.get('safe') ? usersNamedSafe : usersNamedUnsafe;
  return Response.json(await find(params.get('name') ?? '', params.get('via') ?? undefined));
}

export async function POST(request: Request) {
  const body = (await request.json()) as { name?: string; via?: string };
  return Response.json(await usersNamedUnsafe(body.name ?? '', body.via));
}
