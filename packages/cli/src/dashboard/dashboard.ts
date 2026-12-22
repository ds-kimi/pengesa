import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_EVENTS_FILE } from '@pengesa/node';
import type { Io } from '../output.ts';
import { type Dashboard, newSecret, startDashboard } from './start.ts';

export const DASHBOARD_HELP: string = `Usage: pengesa dashboard [files...] [--port 4319] [--ingest] [--secret <secret>]

Serves a local page with the events of your app: timeline, top rules and
sources, each event with its matched value, and an allow entry to copy for
a false positive. Listens on 127.0.0.1 only. Nothing leaves the machine.

  files              JSON Lines written by fileSink(), or a saved stdout
                     log. Followed live. Default: ${DEFAULT_EVENTS_FILE}
  --port <port>      Default: 4319. 0 picks a free port
  --ingest           Also accept events posted by webhookSink() on /ingest
  --secret <secret>  Secret the ingest port requires. Default:
                     PENGESA_DASHBOARD_SECRET, else a new random one
`;

const OPTIONS = {
  port: { type: 'string', default: '4319' },
  ingest: { type: 'boolean' },
  secret: { type: 'string' },
  help: { type: 'boolean' },
} as const;

function howTo(dashboard: Dashboard, files: readonly string[], secret: string | undefined): string {
  const lines = [
    `pengesa dashboard on ${dashboard.url}`,
    `Reading ${files.join(', ')} (${dashboard.store.all().length} events so far), live.`,
    `  To write it: install(config, { sinks: [stdoutSink(), fileSink()] })`,
    `  stdoutSink from 'pengesa', fileSink from 'pengesa/node'.`,
  ];
  if (secret) {
    lines.push(
      `Ingest on ${dashboard.url}/ingest. In the app:`,
      `  webhookSink({ url: '${dashboard.url}/ingest', secret: process.env.PENGESA_DASHBOARD_SECRET })`,
      `  with PENGESA_DASHBOARD_SECRET=${secret}`,
    );
  }
  return `${lines.join('\n')}\nCtrl+C to stop.\n`;
}

/** `pengesa dashboard`: runs until interrupted. */
export async function dashboard(argv: readonly string[], io: Io, cwd: string): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    options: OPTIONS,
    allowPositionals: true,
  });
  if (values.help) {
    io.out(DASHBOARD_HELP);
    return 0;
  }
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error(`--port ${values.port} is not a port`);
  const labels = positionals.length ? positionals : [DEFAULT_EVENTS_FILE];
  // `--secret "$UNSET"` is an empty text: ingest would stay off, and nobody would say so.
  const secret =
    values.secret ||
    (values.ingest ? process.env.PENGESA_DASHBOARD_SECRET || newSecret() : undefined);
  const files = labels.map((file) => resolve(cwd, file));
  const running = await startDashboard({ files, labels, port, secret, root: cwd });
  io.out(howTo(running, labels, secret));
  await new Promise<void>((done) => {
    process.once('SIGINT', done);
    process.once('SIGTERM', done);
  });
  await running.close();
  return 0;
}
