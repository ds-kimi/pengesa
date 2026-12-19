import type { PengesaConfig, SecurityEvent } from '@pengesa/core';
import { type InstallOptions, install } from '../../src/index.ts';
import { type Handler, startServer, type TestServer } from './server.ts';

export interface TestApp {
  server: TestServer;
  events: SecurityEvent[];
  errors: unknown[];
  get(path: string): Promise<Response>;
}

/** The value of the query parameter `name` of a request. */
export function param(url: string | undefined, name: string): string {
  return new URL(url ?? '/', 'http://x').searchParams.get(name) ?? '';
}

/** Installs pengesa with `config` and serves `routes` by path. */
export async function startApp(
  config: PengesaConfig,
  routes: Record<string, Handler>,
  options: InstallOptions = {},
): Promise<TestApp> {
  const events: SecurityEvent[] = [];
  const errors: unknown[] = [];
  install(config, {
    log: false,
    sinks: [{ name: 'test', write: (event) => void events.push(event) }],
    onError: (error) => errors.push(error),
    ...options,
  });
  const server = await startServer((req, res) => {
    const route = routes[(req.url ?? '/').split('?')[0] as string];
    if (route) return route(req, res);
    res.statusCode = 404;
    res.end();
  });
  return { server, events, errors, get: (path) => fetch(`${server.url}${path}`) };
}
