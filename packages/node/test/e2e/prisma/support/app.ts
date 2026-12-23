import { defineDetector, type PengesaConfig } from '@pengesa/core';
import { guard, install } from '../../../../src/index.ts';
import { readBody, startServer, type TestServer } from '../../../support/server.ts';
import type { Client, Installed } from './target.ts';

type Work = (db: Client) => Promise<unknown>;

export interface PrismaApp {
  server: TestServer;
  guarded: Client;
  plain: Client;
  /** Rules reported since it was last emptied. */
  reported: string[];
  /** The lines of the application those reports named. */
  lines: string[];
  /** SQL texts the application's detectors were shown. */
  shown: string[];
  /** Raw SQL texts that Prisma says it sent. */
  sent: string[];
  errors: unknown[];
  /** What the next request does with a client, and what came of it. */
  next: { work: Work; on: Client; outcome?: unknown };
  close(): Promise<void>;
}

/** What an application can see of the result: its value, or all of its error. */
async function outcomeOf(work: () => Promise<unknown>): Promise<unknown> {
  const text = (_: string, value: unknown) => (typeof value === 'bigint' ? `${value}n` : value);
  try {
    return { value: JSON.stringify(await work(), text) };
  } catch (error) {
    const { name, message, code, meta } = error as Error & { code?: unknown; meta?: unknown };
    const type = (error as Error).constructor.name;
    return { type, name, message, code, meta: JSON.stringify(meta) };
  }
}

/** Serves an application with two clients of the same Prisma, one of them given to `guard()`. */
export async function startPrismaApp(
  installed: Installed,
  url: string,
  config: PengesaConfig,
): Promise<PrismaApp> {
  const [reported, shown, sent, errors]: [string[], string[], string[], unknown[]] = [
    [],
    [],
    [],
    [],
  ];
  const lines: string[] = [];
  const why = 'keeps the text of each query';
  const check = ({ call }: { call: { text: string } }) => void shown.push(call.text);
  const keeps = defineDetector({ id: 'app.keeps', on: 'sql', why, check });
  install(config, {
    root: installed.root,
    log: false,
    detectors: [keeps],
    onError: (error) => errors.push(error),
    sinks: [
      {
        name: 'test',
        write: ({ findings }) => {
          reported.push(...findings.map((f) => f.ruleId));
          lines.push(...findings.flatMap(({ at }) => at ?? []));
        },
      },
    ],
  });
  const plain = installed.connect(url);
  const guarded = guard(installed.connect(url));
  guarded.$on('query', (event: { query: string }) => sent.push(event.query));
  const next: PrismaApp['next'] = { work: async () => undefined, on: guarded };
  const server = await startServer(async (req, res) => {
    await readBody(req);
    next.outcome = await outcomeOf(() => next.work(next.on));
    if (!res.headersSent) res.end();
  });
  const close = async () => {
    await server.close();
    for (const client of [plain, guarded]) await client.$disconnect();
  };
  return { server, guarded, plain, reported, lines, shown, sent, errors, next, close };
}
