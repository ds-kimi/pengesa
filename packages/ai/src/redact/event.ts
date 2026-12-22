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

// Addresses, of a client or of a mailbox, are personal data. What a model
// needs from them is only "the same one or not": a pseudonym keeps that and
// nothing else.
function pseudonyms(kind: string): (address: string) => string {
  const names = new Map<string, string>();
  return (address) => {
    const name = names.get(address) ?? `${kind}-${names.size + 1}`;
    names.set(address, name);
    return name;
  };
}

type Scrub = (text: string) => string;

function finding(f: SecurityEvent['findings'][number], clean: Scrub): AiEvent['findings'][number] {
  const out: AiEvent['findings'][number] = {
    ruleId: f.ruleId,
    level: f.level,
    wouldBlock: f.wouldBlock,
    reason: clean(f.reason),
  };
  if (f.source) out.source = f.source;
  if (f.key) out.key = clean(f.key);
  if (f.value) out.value = clean(f.value);
  return out;
}

/** The events as they leave the machine. Numbered from 1 in the order given. */
export function redactForAi(events: readonly SecurityEvent[]): AiEvent[] {
  const clientOf = pseudonyms('client');
  const emailOf = pseudonyms('email');
  const clean: Scrub = (text) => scrub(text, (email) => `[${emailOf(email.toLowerCase())}]`);
  return events.map((event, i) => {
    const out: AiEvent = {
      n: i + 1,
      time: event.time,
      type: event.type,
      mode: event.mode,
      method: event.request.method,
      path: clean(event.request.path),
      client: clientOf(event.request.ip ?? 'unknown'),
      findings: event.findings.map((f) => finding(f, clean)),
    };
    if (event.request.userAgent) out.userAgent = clean(event.request.userAgent);
    if (event.error) out.error = clean(event.error);
    return out;
  });
}
