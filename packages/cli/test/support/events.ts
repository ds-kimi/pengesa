import { request } from 'node:http';
import { EVENT_SCHEMA, type SecurityEvent } from '@pengesa/core';

/** An event as pengesa writes it, with `overrides` applied. */
export function sample(overrides: Partial<SecurityEvent> = {}): SecurityEvent {
  return {
    schema: EVENT_SCHEMA,
    engine: '0.0.0',
    time: '2026-12-19T10:00:00.000Z',
    type: 'flag',
    mode: 'monitor',
    request: { method: 'GET', path: '/search?q=x', ip: '203.0.113.7' },
    findings: [
      {
        ruleId: 'sqli.sink',
        level: 'stable',
        action: 'flag',
        wouldBlock: true,
        reason: 'query structure changed (pg)',
        source: 'query',
        key: 'q',
        value: "' OR 1=1--",
      },
    ],
    ...overrides,
  };
}

export const line = (event: SecurityEvent): string => `${JSON.stringify({ pengesa: event })}\n`;

export interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** An HTTP call where the Host header can be chosen, which `fetch` forbids. */
export function call(
  url: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<Answer> {
  return new Promise((done, fail) => {
    const req = request(
      url,
      { method: options.method ?? 'GET', headers: options.headers },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => done({ status: res.statusCode ?? 0, headers: res.headers, body }));
      },
    );
    req.on('error', fail);
    req.end(options.body);
  });
}

export async function until(check: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 50));
  }
}
