import { parseArgs } from 'node:util';
import type { RouteRecord } from '@pengesa/node/internal';
import { readStatus } from '../doctor/status.ts';
import type { Io } from '../output.ts';

export const ROUTES_HELP: string = `Usage: pengesa routes [--shapes] [--status <file>] [--json]

Lists the routes the running app has served: hits, status classes, the
dangerous calls each one reached (SQL, shell, files, outbound) and the
names of its query parameters and JSON body keys with their type. Values
are never recorded. Use it to see which routes reach a sink before you
turn block mode on.

With --shapes, also the SQL queries each route ran, with every value taken
out, and the hosts it connected to: what onlyQueries() and onlyHosts() take.

  --shapes         Add the query shapes and the hosts of each route
  --status <file>  Status file the app writes. Default: PENGESA_STATUS_FILE,
                   else the one for this folder
  --json           Print the routes as JSON, shapes and hosts included
`;

/** What the route ran and connected to; both are absent from the file when none was seen. */
function calls({ shapes = [], hosts = [], moreShapes }: RouteRecord): string[] {
  const lines = shapes.map((shape, i) => `${i ? '         ' : '  runs:  '} ${shape}`);
  if (moreShapes)
    lines.push('          (and queries not listed: too many, too long or unreadable)');
  if (hosts.length) lines.push(`  hosts:  ${hosts.join(', ')}`);
  return lines;
}

function line(route: RouteRecord, withCalls: boolean): string {
  const statuses = Object.entries(route.statuses).map(([group, n]) => `${group} ${n}`);
  const body = Object.entries(route.body).map(([path, type]) => `${path}: ${type}`);
  const lines = [`${route.method} ${route.path}  ${route.hits} hits (${statuses.join(', ')})`];
  if (route.sinks.length) lines.push(`  sinks:  ${route.sinks.join(', ')}`);
  if (route.params.length) lines.push(`  query:  ${route.params.join(', ')}`);
  if (body.length) lines.push(`  body:   ${body.join(', ')}`);
  if (withCalls) lines.push(...calls(route));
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
    options: {
      status: { type: 'string' },
      shapes: { type: 'boolean' },
      json: { type: 'boolean' },
      help: { type: 'boolean' },
    },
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
      `${list.map((route) => line(route, values.shapes ?? false)).join('\n\n')}\n${status.alive ? '' : '\n(the app that wrote this has stopped)\n'}`,
    );
  return 0;
}
