import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { SecurityEvent } from '@pengesa/core';
import { DEFAULT_EVENTS_FILE } from '@pengesa/node';
import { missing, readEvents } from '../events/read/files.ts';
import { parseTime, within } from '../events/summary/period.ts';
import { summarize } from '../events/summary/stats.ts';
import { type Io, terminalSafe } from '../output.ts';
import { boundsOf, writeInside } from '../project/inside.ts';
import { linesSection } from './lines.ts';
import { allowSection, counts, notable, totals } from './sections.ts';

export const REPORT_HELP: string = `Usage: pengesa report [files...] [--since 7d] [--until <time>] [--out <file>]

Writes a Markdown summary of the events in a period: outcomes, the lines of your
code to fix, top rules, client addresses and paths, the latest blocks, and allow entries to copy
for false positives. Reads JSON Lines written by fileSink(), or a saved
stdout log (other lines are skipped). Rotated files are included.

  files            Default: ${DEFAULT_EVENTS_FILE}
  --since <time>   30m, 24h, 7d, 2w or a date. Default: 7d
  --until <time>   Same forms. Default: now
  --out <file>     Write the report there instead of stdout
`;

const OPTIONS = {
  since: { type: 'string', default: '7d' },
  until: { type: 'string' },
  out: { type: 'string' },
  help: { type: 'boolean' },
} as const;

/** The report text for these events; `sources` names where they came from. */
export function renderReport(events: SecurityEvent[], period: string, sources: string): string {
  const stats = summarize(events);
  const head = `# pengesa report\n\nPeriod: ${period}. Events read from ${sources}.\n`;
  if (!stats.total) return `${head}\nNo events in this period.\n`;
  const parts = [
    head,
    `${totals(stats)}\n`,
    linesSection(events),
    counts('Top rules', 'Rule', stats.rules),
    counts('Top client addresses', 'Address', stats.sources),
    counts('Top paths', 'Path', stats.paths),
    notable(events),
    allowSection(events.filter((e) => e.type !== 'error')),
  ];
  return parts.filter(Boolean).join('\n');
}

/** `pengesa report`. */
export function report(argv: readonly string[], io: Io, cwd: string): number {
  const { values, positionals } = parseArgs({
    args: [...argv],
    options: OPTIONS,
    allowPositionals: true,
  });
  if (values.help) {
    io.out(REPORT_HELP);
    return 0;
  }
  const files = positionals.length ? positionals : [DEFAULT_EVENTS_FILE];
  const until = values.until ? parseTime(values.until) : new Date();
  const since = parseTime(values.since, until);
  // "No events" would read as good news.
  if (since >= until) throw new Error('--since is not before --until: no event can be in between');
  const events = within(readEvents(files.map((f) => resolve(cwd, f))), since, until);
  io.err(missing(files, cwd));
  const period = `${since.toISOString()} to ${until.toISOString()}`;
  const text = renderReport(events, period, files.join(', '));
  if (values.out) {
    const out = resolve(cwd, values.out);
    // Somebody will `cat` it, and the values in it were chosen by clients.
    writeInside(boundsOf(cwd, dirname(out)), out, terminalSafe(text));
    io.out(`Report of ${events.length} events written to ${values.out}\n`);
  } else io.out(text);
  return 0;
}
