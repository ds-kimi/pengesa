export type Params<K extends string> = { params: Promise<Record<K, string>> };

export function fail(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

export async function readJson<T>(request: Request): Promise<Partial<T>> {
  const body: unknown = await request.json().catch(() => undefined);
  return typeof body === 'object' && body !== null ? (body as Partial<T>) : {};
}
