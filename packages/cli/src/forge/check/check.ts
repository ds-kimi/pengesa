import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { rulesFor } from '@pengesa/rules';
import { readStatus } from '../../doctor/status.ts';
import { installedVersions } from '../../doctor/versions.ts';
import type { Io } from '../../output.ts';
import { loadConfig } from '../../replay/config.ts';
import { changedJson, changedText } from '../lock/print.ts';
import { changedWays, type Watched } from '../lock/watched.ts';
import { mapApp } from '../map/map.ts';
import { DETECTORS } from './load/find.ts';
import { type Loaded, loadDetectors } from './load/load.ts';
import { resultsText } from './print.ts';
import { prove } from './prove.ts';
import { recordedTraffic, TRAFFIC } from './run/moves/traffic.ts';

export const CHECK_HELP: string = `Usage: pengesa forge check [--changed] [--traffic <file or folder>] [--config <file>] [--json]

Proves the detectors in ${DETECTORS}/ against their own cases, in
<name>.cases.ts next to each. Nothing is sent and no query is made. A
detector is

  proved     when it catches every attack case, lets every normal case
             through, and at least one attack gets through without it, with
             every built-in rule in block mode
  redundant  when the attacks are refused without it
  rejected   when a case goes wrong, there are fewer than 2 attacks or 5
             normal cases, or the file does more than compute: anything
             async, the network, files, the process, timers, code from text

  --changed   Only the detectors that watch what changed since
              pengesa/map.lock.json; also fails while a change has no answer
  --traffic   Recorded requests, as for pengesa replay. A detector that
              reports one stays proved, and the request is listed.
              Default: ${TRAFFIC}/
  --config    pengesa config, for its tenant setting. Default: the one of
              the running app
  --json      Print the results as JSON

Exit code 1 when a detector in use is not proved.
`;

const OPTIONS = {
  changed: { type: 'boolean' },
  traffic: { type: 'string' },
  config: { type: 'string' },
  json: { type: 'boolean' },
  help: { type: 'boolean' },
} as const;

interface Work {
  loaded: Loaded[];
  isChosen: (one: Loaded) => boolean;
  changes?: Watched[];
}

/** What to prove: all of it, or what the changes touch. One that does not load may be either. */
async function workOf(root: string, onlyChanged: boolean): Promise<Work> {
  if (!onlyChanged) return { loaded: await loadDetectors(root), isChosen: () => true };
  const { changes, loaded } = await changedWays(root, mapApp(root).signed);
  const touched = new Set(changes.flatMap(({ detectors }) => detectors));
  return { loaded, changes, isChosen: ({ id, detector }) => !detector || touched.has(id) };
}

/** `pengesa forge check`. */
export async function forgeCheck(argv: readonly string[], io: Io, cwd: string): Promise<number> {
  const { values } = parseArgs({ args: [...argv], options: OPTIONS });
  if (values.help) {
    io.out(CHECK_HELP);
    return 0;
  }
  const { loaded, isChosen, changes } = await workOf(cwd, values.changed ?? false);
  const { config } = await loadConfig(
    values.config && resolve(cwd, values.config),
    readStatus(cwd),
  );
  const traffic = recordedTraffic(cwd, values.traffic);
  const builtIn = { rules: rulesFor(installedVersions(cwd)), tenant: config.tenant };
  const results = await prove(loaded, isChosen, { builtIn, traffic });
  const open = changes?.some(({ detectors }) => !detectors.length) ?? false;
  const failed = open || results.some(({ wired, verdict }) => wired && verdict !== 'proved');
  if (values.json) {
    const changed = changes && { changes: changedJson(changes) };
    io.out(
      `${JSON.stringify({ schema: 1, ok: !failed, detectors: results, ...changed }, null, 2)}\n`,
    );
    return failed ? 1 : 0;
  }
  if (changes) io.out(`${changedText(changes)}\n`);
  if (results.length) io.out(resultsText(results, traffic?.moves.length ?? 0));
  else if (!changes) io.out(`  No detector in ${DETECTORS}/\n`);
  return failed ? 1 : 0;
}
