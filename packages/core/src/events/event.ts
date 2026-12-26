import type { Mode } from '../config/types.ts';
import type { NormalizedRequest } from '../request/types.ts';
import type { Decision, Finding } from '../rules/decision.ts';
import { VERSION } from '../version.ts';
import { maskFields, maskSecrets } from './mask.ts';
import { redactText, redactValue, truncate } from './redact.ts';

/** Version of the event JSON. Changes follow semver (D15). */
export const EVENT_SCHEMA = 1;

/**
 * The method of an event raised in a job started by `guardJob()`, which has
 * no HTTP request. Its path is the job's name. No HTTP parser accepts this
 * method, so an event that carries it cannot come from a client.
 */
export const JOB_METHOD = 'JOB';

export interface EventFinding {
  ruleId: string;
  level: Finding['level'];
  action: Finding['action'];
  wouldBlock: boolean;
  reason: string;
  source?: string;
  key?: string;
  /** Redacted and truncated. */
  value?: string;
  /**
   * The line of the application that made the dangerous call, from the root
   * of the app: `lib/search.ts:14`. Absent when it is not known for sure.
   */
  at?: string;
  /** Up to three lines that led to it, nearest first. */
  via?: string[];
}

export interface SecurityEvent {
  schema: typeof EVENT_SCHEMA;
  engine: string;
  time: string;
  type: 'block' | 'flag' | 'error';
  mode: Mode;
  request: { method: string; path: string; ip?: string; userAgent?: string };
  /** Only the id given to `setUser`, never other user fields. */
  user?: { id: string };
  findings: EventFinding[];
  timedOut?: true;
  error?: string;
}

function eventFinding(finding: Finding): EventFinding {
  const out: EventFinding = {
    ruleId: finding.ruleId,
    level: finding.level,
    action: finding.action,
    wouldBlock: finding.wouldBlock,
    reason: truncate(finding.reason),
  };
  if (finding.source !== undefined) out.source = finding.source;
  // JSON sent as a form is one name that holds the text up to the first `=`.
  if (finding.key !== undefined) out.key = redactText(finding.key, 100);
  if (finding.value !== undefined)
    out.value = redactValue(finding.source, finding.key, finding.value);
  if (finding.at !== undefined) out.at = truncate(finding.at);
  if (finding.via?.length) out.via = finding.via.map((line) => truncate(line));
  return out;
}

/** Builds the event for a decision; only call it for `flag`, `block` or an error. */
export function createEvent(
  decision: Decision,
  request: Pick<NormalizedRequest, 'method' | 'rawPath' | 'headers'>,
  mode: Mode,
  now: Date = new Date(),
): SecurityEvent {
  const type = decision.error ? 'error' : decision.action === 'block' ? 'block' : 'flag';
  const info: SecurityEvent['request'] = {
    method: request.method,
    path: truncate(maskFields(maskSecrets(request.rawPath), true)),
  };
  if (decision.ip) info.ip = decision.ip;
  const ua = request.headers.get('user-agent');
  if (ua) info.userAgent = truncate(ua);
  const event: SecurityEvent = {
    schema: EVENT_SCHEMA,
    engine: VERSION,
    time: now.toISOString(),
    type,
    mode,
    request: info,
    findings: decision.findings.map(eventFinding),
  };
  if (decision.user !== undefined) event.user = { id: truncate(decision.user, 100) };
  if (decision.timedOut) event.timedOut = true;
  if (decision.error) event.error = redactText(decision.error);
  return event;
}
