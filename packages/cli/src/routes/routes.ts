import { parseArgs } from 'node:util';
import type { RouteRecord } from '@pengesa/node/internal';
import { readStatus } from '../doctor/status.ts';
import type { Io } from '../output.ts';

export const ROUTES_HELP: string = `Usage: pengesa routes [--status <file>] [--json]

Lists the routes the running app has served: hits, status classes, the
dangerous calls each one reached (SQL, shell, files, outbound) and the
names of its query parameters and JSON body keys with their type. Values
are never recorded. Use it to see which routes reach a sink before you
turn block mode on.

  --status <file>  Status file the app writes. Default: PENGESA_STATUS_FILE,
                   else the one for this folder
  --json           Print the routes as JSON
`;

function line(route: RouteRecord): string {
  const statuses = Object.entries(route.statuses).map(([group, n]) => `${group} ${n}`);
  const body = Object.entries(route.body).map(([path, type]) => `${path}: ${type}`);
  const lines = [`${route.method} ${route.path}  ${route.hits} hits (${statuses.join(', ')})`];
  if (route.sinks.length) lines.push(`  sinks:  ${route.sinks.join(', ')}`);
  if (route.params.length) lines.push(`  query:  ${route.params.join(', ')}`);
  if (body.length) lines.push(`  body:   ${body.join(', ')}`);
  return lines.join('\n');
}

/** Routes reaching a sink first, then by traffic. */
function ordered(routes: readonly RouteRecord[]): RouteRecord[] {
  return [...routes].sort(
    (a, b) => b.sinks.length - a.sinks.length || b.hits - a.hits || a.path.localeCompare(b.path),
  );
}

/** `pengesa routes`: reads the status file and prints what it holds. */
export function routes(argv: readonly string[], io: Io, cwd: string): number {
  const { values } = parseArgs({
    args: [...argv],
    options: { status: { type: 'string' }, json: { type: 'boolean' }, help: { type: 'boolean' } },
  });
  if (values.help) {
    io.out(ROUTES_HELP);
    return 0;
  }
  const status = readStatus(cwd, values.status);
  if (!status.snapshot) {
    io.err(
      `No status file at ${status.file}. Start the app with install() outside production\nand tests, or set PENGESA_STATUS_FILE for both the app and this command.\n`,
    );
    return 1;
  }
  const list = ordered(status.snapshot.routes ?? []);
  if (values.json) io.out(`${JSON.stringify(list, null, 2)}\n`);
  else if (!list.length) io.out('No routes served yet.\n');
  else
    io.out(
      `${list.map(line).join('\n\n')}\n${status.alive ? '' : '\n(the app that wrote this has stopped)\n'}`,
    );
  return 0;
}
