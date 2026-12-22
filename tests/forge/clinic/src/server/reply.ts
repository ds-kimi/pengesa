export type Params<K extends string> = { params: Promise<Record<K, string>> };

export const refuse = (status: number, error: string) => Response.json({ error }, { status });

export async function bodyOf<T>(request: Request): Promise<Partial<T>> {
  const body: unknown = await request.json().catch(() => undefined);
  return typeof body === 'object' && body !== null ? (body as Partial<T>) : {};
}
