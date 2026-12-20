import type {
  NormalizedRequest,
  ResolvedConfig,
  Rule,
  RuleContext,
  RuleMatch,
} from '@pengesa/core';
import { AGENT_GROUPS } from './groups.ts';

const GROUP = 'group:';

function groupOf(entry: string): readonly string[] | undefined {
  const name = entry.slice(GROUP.length);
  return Object.hasOwn(AGENT_GROUPS, name) ? AGENT_GROUPS[name] : undefined;
}

/** Entry and lowercase token, groups expanded. Unknown groups are config errors. */
function expand(entries: readonly string[]): Array<[entry: string, token: string]> {
  return entries.flatMap((entry) => {
    if (!entry.startsWith(GROUP)) return [[entry, entry.toLowerCase()] as [string, string]];
    const group = groupOf(entry) ?? [];
    return group.map((token) => [entry, token.toLowerCase()] as [string, string]);
  });
}

const compiled = new WeakMap<readonly string[], Array<[string, string]>>();

// Files that tell crawlers what they may fetch: refusing them would stop a
// polite crawler from ever learning it is not welcome.
const ALWAYS_SERVED = /^\/(?:robots\.txt$|\.well-known(?:\/|$))/;

function check(request: NormalizedRequest, context: RuleContext): RuleMatch | undefined {
  const entries = context.denyUserAgents;
  const agent = request.headers.get('user-agent');
  if (!entries?.length || !agent || ALWAYS_SERVED.test(request.path)) return undefined;
  let tokens = compiled.get(entries);
  if (!tokens) {
    tokens = expand(entries);
    compiled.set(entries, tokens);
  }
  const lower = agent.toLowerCase();
  const hit = tokens.find(([, token]) => lower.includes(token));
  if (!hit) return undefined;
  return {
    reason: `user agent matches deny.userAgents entry ${hit[0]}`,
    source: 'header',
    key: 'user-agent',
    value: agent,
  };
}

function checkConfig(config: ResolvedConfig): string[] {
  return config.denyUserAgents.flatMap((entry, i) => {
    if (!entry.startsWith(GROUP) || groupOf(entry)) return [];
    const known = Object.keys(AGENT_GROUPS).map((name) => GROUP + name);
    return [`deny.userAgents[${i}] names an unknown group "${entry}" (known: ${known.join(', ')})`];
  });
}

/** `deny.userAgents`: a list the user wrote, so it ships stable. */
export const uaDeny: Rule = {
  id: 'ua.deny',
  level: 'stable',
  phase: 'request',
  description: 'A user agent on the deny.userAgents list.',
  check,
  checkConfig,
};
