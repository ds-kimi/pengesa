import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Mode } from '@pengesa/core';
import { rulesFor } from '@pengesa/rules';
import { readStatus } from '../doctor/status.ts';
import { installedVersions } from '../doctor/versions.ts';
import type { Io } from '../output.ts';
import { loadConfig } from './config.ts';
import { judge, type Verdict, warningsOf } from './judge.ts';
import { loadCases, type ReplayCase } from './load.ts';
import { formatVerdicts, overall } from './print.ts';

export const REPLAY_HELP = `Usage: pengesa replay <file or folder> [--config <file>] [--mode block|monitor] [--json] [--all]

Replays recorded requests against your config and prints what would be
blocked. Nothing is sent anywhere. A case is {"request": {"method", "url",
"headers", "body"}}, optionally with "id", "label" ("attack" or "benign")
and "sink" (see corpus/README.md). Files: .json (one case or an array),
.jsonl (one per line), or a folder of them.

  --config <file>   pengesa config (JSON or a module exporting it). Default:
                    the config of the running app, else the defaults
  --mode <mode>     mode to replay in. Default: block, to see what
                    switching to block would do
  --json            print one result per case as JSON
  --all             list every case, not the first 20 of each kind

Exit code 1 when a case labelled benign would be blocked.
`;

const OPTIONS = {
  config: { type: 'string' },
  mode: { type: 'string', default: 'block' },
  status: { type: 'string' },
  json: { type: 'boolean' },
  all: { type: 'boolean' },
  help: { type: 'boolean' },
} as const;

function modeOf(text: string): Mode {
  if (text === 'block' || text === 'monitor') return text;
  throw new Error(`--mode ${text}: use block or monitor`);
}

// "Nothing would be blocked" out of nothing would pass a check in CI.
function casesAt(path: string, typed: string): ReplayCase[] {
  const cases = loadCases(path);
  if (!cases.length) throw new Error(`${typed} holds no recorded request`);
  return cases;
}

const asJson = (verdicts: readonly Verdict[]) =>
  `${verdicts.map((v) => JSON.stringify({ ...v, case: v.case.id, overall: overall(v) })).join('\n')}\n`;

/** `pengesa replay <path>`. */
export async function replay(argv: readonly string[], io: Io, cwd: string): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    options: OPTIONS,
    allowPositionals: true,
  });
  const [path] = positionals;
  if (values.help || !path) {
    io.out(REPLAY_HELP);
    return path || values.help ? 0 : 1;
  }
  const mode = modeOf(values.mode);
  const cases = casesAt(resolve(cwd, path), path);
  const loaded = await loadConfig(
    values.config && resolve(cwd, values.config),
    readStatus(cwd, values.status),
  );
  const versions = installedVersions(cwd);
  const rules = rulesFor(versions);
  for (const text of warningsOf(loaded.config, rules)) io.err(`warning: ${text}\n`);
  const verdicts = await judge(cases, { ...loaded.config, mode }, rules);
  if (values.json) io.out(asJson(verdicts));
  else {
    const nextVersion = versions.next ? `, rules for next ${versions.next}` : '';
    const from = `mode ${mode}, config from ${loaded.source}${nextVersion}`;
    io.out(`Replayed ${cases.length} requests in ${from}.\n`);
    io.out(formatVerdicts(verdicts, values.all === true));
  }
  return verdicts.some((v) => v.case.label === 'benign' && overall(v) === 'block') ? 1 : 0;
}
