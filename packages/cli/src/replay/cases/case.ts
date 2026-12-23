import { basename } from 'node:path';
import type { RequestLike, SinkCall } from '@pengesa/core';

/** A recorded request to replay. Only `request` is required. */
export interface ReplayCase {
  id: string;
  label?: 'attack' | 'benign' | undefined;
  request: RequestLike;
  sink?: SinkCall | undefined;
  /** The ids given to `setUser` and `setTenant`, for the detectors of the app. */
  user?: string | undefined;
  tenant?: string | undefined;
}

export type Label = ReplayCase['label'];

const SINKS: ReadonlyArray<SinkCall['kind']> = [
  'sql',
  'shell',
  'argv',
  'path',
  'nosql',
  'prisma',
  'outbound',
  'code',
  'tenant',
  'html',
  'template',
  'log',
  'assign',
];

/** JSON as somebody saved it: some Windows editors put a byte order mark first. */
export function parseJson(text: string, where: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, '')) as unknown;
  } catch (error) {
    throw new Error(`${where}: ${(error as Error).message}`);
  }
}

function isHeader(value: unknown): boolean {
  return Array.isArray(value)
    ? value.every((one) => typeof one === 'string')
    : value === undefined || typeof value === 'string';
}

/**
 * What the engine could not read in a request written by hand. A body given
 * as an object is the one that matters: nothing in it would be looked at, and
 * the attack in it counted as allowed.
 */
function wrongIn({
  method,
  headers,
  body,
}: Partial<Record<keyof RequestLike, unknown>>): string | undefined {
  if (method !== undefined && typeof method !== 'string') return 'request.method is a text';
  if (body != null && typeof body !== 'string')
    return 'request.body is the text as sent, e.g. "{\\"q\\":1}", not the value it stands for';
  if (headers == null) return undefined;
  if (typeof headers === 'object' && Object.values(headers).every(isHeader)) return undefined;
  return 'request.headers is an object of names and texts, e.g. { "content-type": "application/json" }';
}

/** Checks the fields a case needs and fills in an id and a label. */
export function toCase(raw: unknown, file: string, index: number, label: Label): ReplayCase {
  const entry = raw as Partial<ReplayCase> | null;
  const where = `${basename(file)}[${index}]`;
  if (!entry || typeof entry.request?.url !== 'string')
    throw new Error(`${where}: a case needs request.url (the URL as received, e.g. "/search?q=1")`);
  if (entry.sink && (!SINKS.includes(entry.sink.kind) || entry.sink.argument === undefined))
    throw new Error(
      `${where}: sink is the call the app makes, as { "kind": "sql", "argument": "SELECT ..." }; kinds: ${SINKS.join(', ')}`,
    );
  const wrong = wrongIn(entry.request);
  if (wrong) throw new Error(`${where}: ${wrong}`);
  const { method = 'GET', body, headers } = entry.request;
  // A recorder writes `null` for what a request did not have.
  const request = {
    ...entry.request,
    method,
    body: body ?? undefined,
    headers: headers ?? undefined,
  };
  const { id = where, sink, user, tenant } = entry;
  return { id, label: entry.label ?? label, request, sink, user, tenant };
}
