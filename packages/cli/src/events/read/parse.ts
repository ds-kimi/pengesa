import { EVENT_SCHEMA, type SecurityEvent } from '@pengesa/core';

const TYPES = new Set(['block', 'flag', 'error']);
// `Date.parse` alone also takes years that no date can be printed for, and words in brackets.
const TIME = /^\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** True when each of these fields is a text or missing. */
function texts(record: Record<string, unknown>, ...names: string[]): boolean {
  return names.every((name) => record[name] === undefined || typeof record[name] === 'string');
}

/**
 * The value as an event, when it has the shape this version writes. Events
 * reach the dashboard from files and from a network port, so nothing is
 * trusted: a wrong shape is skipped, never half-rendered.
 */
export function asEvent(value: unknown): SecurityEvent | undefined {
  const event = isRecord(value) && 'pengesa' in value ? value.pengesa : value;
  if (!isRecord(event) || event.schema !== EVENT_SCHEMA) return undefined;
  if (!TYPES.has(event.type as string) || typeof event.time !== 'string') return undefined;
  if (!TIME.test(event.time) || Number.isNaN(Date.parse(event.time))) return undefined;
  const request = event.request;
  if (!isRecord(request) || typeof request.method !== 'string' || typeof request.path !== 'string')
    return undefined;
  if (!texts(request, 'ip', 'userAgent') || !texts(event, 'error', 'mode', 'engine'))
    return undefined;
  if (!Array.isArray(event.findings) || !event.findings.every(isFinding)) return undefined;
  return event as unknown as SecurityEvent;
}

function isFinding(value: unknown): boolean {
  if (!isRecord(value) || typeof value.ruleId !== 'string' || typeof value.reason !== 'string')
    return false;
  const { via } = value;
  if (via !== undefined && !(Array.isArray(via) && via.every((line) => typeof line === 'string')))
    return false;
  return texts(value, 'level', 'action', 'source', 'key', 'value', 'at');
}

/** False for the other lines of a log, which are most of it: parsing them took most of the time. */
function mayBeEvent(line: string, start: number): boolean {
  return line.startsWith('{"pengesa":', start) || line.includes('"findings"', start);
}

/**
 * Events in a text: JSON Lines (the file sink, or captured stdout where
 * other log lines are skipped), or one JSON body from the webhook sink
 * (`{ schema, events }`, an array, or a single event).
 */
export function parseEvents(text: string): SecurityEvent[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  try {
    const whole: unknown = JSON.parse(trimmed);
    const list = isRecord(whole) && Array.isArray(whole.events) ? whole.events : whole;
    return (Array.isArray(list) ? list : [list]).flatMap((item) => asEvent(item) ?? []);
  } catch {
    return trimmed.split('\n').flatMap((line) => {
      const start = line.indexOf('{');
      if (start < 0 || !mayBeEvent(line, start)) return [];
      try {
        return asEvent(JSON.parse(line.slice(start))) ?? [];
      } catch {
        return [];
      }
    });
  }
}
