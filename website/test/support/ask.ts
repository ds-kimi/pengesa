import { programsIn } from '../../../packages/core/src/commands/index.ts';
import type { PengesaConfig } from '../../../packages/core/src/config/types.ts';
import { createEngine, type Engine } from '../../../packages/core/src/engine/engine.ts';
import { compileOutboundAllow } from '../../../packages/core/src/outbound/hosts.ts';
import { refusedOrigin } from '../../../packages/next/src/guard/caller/origin.ts';
import type { GuardSession } from '../../../packages/next/src/scope/types.ts';
import { defaultRules, serverRules } from '../../../packages/rules/src/index.ts';

/** The engine as an app gets it, and with every rule it can have. Throws on a wrong setting. */
export function engineWith(config: PengesaConfig): Engine {
  const rules = [...new Set([...defaultRules, ...serverRules])];
  const options = { rules, sinks: [], env: {}, countsFailures: true };
  return createEngine({ timeBudgetMs: 10_000, ...config }, options);
}

function readRequest(text: string) {
  const [first = '', ...lines] = text.split('\n');
  const [method = '', url = '', times = '×1'] = first.split(' ');
  const fields = lines.map((line) => line.split(/: (.*)/).slice(0, 2) as [string, string]);
  const { client: socketIp, user, ...headers } = Object.fromEntries(fields);
  return { user, times: Number(times.slice(1)), request: { method, url, headers, socketIp } };
}

/** What the rules say of a request that is written out in the documentation. */
async function rulesAsked(text: string, config: PengesaConfig): Promise<string[]> {
  const engine = engineWith(config);
  const { request, times, user } = readRequest(text);
  const found: string[] = [];
  for (let sent = 1; sent <= times; sent++) {
    const { findings } = await engine.inspect(request);
    found.push(...findings.map(({ ruleId }) => ruleId));
  }
  const { findings } = user ? await engine.inspectUser(request, user) : { findings: [] };
  return [...found, ...findings.map(({ ruleId }) => ruleId)];
}

function isForeign(text: string): boolean {
  const headers = new Headers(readRequest(text).request.headers);
  return refusedOrigin({ headers, report: () => true } as unknown as GuardSession);
}

/** Whether the rule reports the example, asked of the code that runs in an app. */
export async function isReported(rule: string, text: string, config: PengesaConfig) {
  if (rule === 'csrf.origin') return isForeign(text);
  if (rule === 'shell.deny') {
    const started = programsIn(text.replace(/^runs /, ''), 'sh');
    return !started?.every((program) => config.commands?.allow?.includes(program));
  }
  if (rule !== 'outbound.deny') return (await rulesAsked(text, config)).includes(rule);
  const [, host = '', port] = text.match(/^connects to (.+):(\d+)$/) ?? [];
  return !compileOutboundAllow(config.outbound?.allow ?? [])(host, Number(port));
}
