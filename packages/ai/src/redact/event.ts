import type { SecurityEvent } from '@pengesa/core';
import { scrub } from './scrub.ts';

/** An event as a model sees it: scrubbed, with the client address replaced. */
export interface AiEvent {
  /** Position in the list sent, which the model refers to in its answer. */
  n: number;
  time: string;
  type: SecurityEvent['type'];
  mode: SecurityEvent['mode'];
  method: string;
  path: string;
  /** `client-1`, `client-2`...: the same address keeps the same name in one call. */
  client: string;
  userAgent?: string;
  findings: {
    ruleId: string;
    level: string;
    wouldBlock: boolean;
    reason: string;
    source?: string;
    key?: string;
    value?: string;
  }[];
  error?: string;
}

// Client addresses are personal data, and what a model needs from them is
// only "same client or not"; a pseudonym keeps that and nothing else.
function pseudonym(names: Map<string, string>, ip: string | undefined): string {
  const key = ip ?? 'unknown';
  let name = names.get(key);
  if (!name) {
    name = `client-${names.size + 1}`;
    names.set(key, name);
  }
  return name;
}

function finding(f: SecurityEvent['findings'][number]): AiEvent['findings'][number] {
  const out: AiEvent['findings'][number] = {
    ruleId: f.ruleId,
    level: f.level,
    wouldBlock: f.wouldBlock,
    reason: scrub(f.reason),
  };
  if (f.source) out.source = f.source;
  if (f.key) out.key = scrub(f.key);
  if (f.value) out.value = scrub(f.value);
  return out;
}

/** The events as they leave the machine. Numbered from 1 in the order given. */
export function redactForAi(events: readonly SecurityEvent[]): AiEvent[] {
  const names = new Map<string, string>();
  return events.map((event, i) => {
    const out: AiEvent = {
      n: i + 1,
      time: event.time,
      type: event.type,
      mode: event.mode,
      method: event.request.method,
      path: scrub(event.request.path),
      client: pseudonym(names, event.request.ip),
      findings: event.findings.map(finding),
    };
    if (event.request.userAgent) out.userAgent = scrub(event.request.userAgent);
    if (event.error) out.error = scrub(event.error);
    return out;
  });
}
