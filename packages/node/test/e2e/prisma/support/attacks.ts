import http from 'node:http';
import type { CorpusCase, SqlDialect } from '@pengesa/core';
import { loadCorpus } from '../../../../../../tests/support/corpus.ts';

export interface Attack {
  id: string;
  sql: string;
  request: CorpusCase['request'];
}

/** The recorded SQL injections of `corpus/` in one dialect, those that a sink refuses. */
export function sqlAttacks(dialect: SqlDialect): Attack[] {
  return loadCorpus()
    .filter(({ detector, label }) => detector === 'sqli' && label === 'attack')
    .flatMap(({ id, sink, request, expect }) =>
      sink?.kind === 'sql' && sink.dialect === dialect && expect.sink === 'block'
        ? [{ id, sql: sink.argument, request }]
        : [],
    );
}

/** Sends the request as recorded, the way it is spelled included, with a header or two more. */
export function sendAttack(
  base: string,
  { request }: Attack,
  headers: Record<string, string>,
): Promise<number | undefined> {
  const { hostname, port } = new URL(base);
  return new Promise((resolve, reject) => {
    const { method = 'GET', url: path, headers: own } = request;
    const sent = http.request({ hostname, port, method, path }, (res) => {
      res.resume().on('end', () => resolve(res.statusCode));
    });
    for (const [name, value] of Object.entries({ ...own, ...headers }))
      if (value !== undefined) sent.setHeader(name, value);
    sent.on('error', reject);
    const { body } = request as { body?: unknown };
    sent.end(
      body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    );
  });
}
