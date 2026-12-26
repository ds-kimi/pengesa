import { VERSION } from '../../version.ts';
import type { SecurityEvent } from '../event.ts';
import type { BatchedSink } from './batch.ts';
import { type WebhookSinkOptions, webhookSink } from './webhook.ts';

export interface OtlpSinkOptions extends Omit<WebhookSinkOptions, 'format' | 'secret'> {
  /** Collector base url (`/v1/logs` is added when missing) or the full logs url. */
  url: string;
  /** Resource attributes. `service.name` defaults to `pengesa`. */
  resource?: Record<string, string | number | boolean>;
}

type AnyValue = { stringValue: string } | { intValue: string } | { boolValue: boolean };
type KeyValue = { key: string; value: AnyValue };

function attr(key: string, value: string | number | boolean | undefined): KeyValue[] {
  if (value === undefined) return [];
  if (typeof value === 'boolean') return [{ key, value: { boolValue: value } }];
  // OTLP JSON carries int64 as a string; non-integers would be rejected.
  if (typeof value === 'number' && Number.isInteger(value))
    return [{ key, value: { intValue: String(value) } }];
  return [{ key, value: { stringValue: String(value) } }];
}

function record(event: SecurityEvent): unknown {
  const first = event.findings[0];
  const warn = event.type !== 'flag';
  const nanos = BigInt(Date.parse(event.time)) * 1_000_000n;
  return {
    timeUnixNano: String(nanos),
    severityNumber: warn ? 13 : 9,
    severityText: warn ? 'WARN' : 'INFO',
    body: { stringValue: first ? `${event.type} ${first.ruleId}: ${first.reason}` : event.type },
    attributes: [
      ...attr('pengesa.type', event.type),
      ...attr('pengesa.mode', event.mode),
      ...attr('pengesa.rule_ids', event.findings.map((f) => f.ruleId).join(',')),
      ...attr('http.request.method', event.request.method),
      ...attr('url.path', event.request.path),
      ...attr('client.address', event.request.ip),
      ...attr('user_agent.original', event.request.userAgent),
      ...attr('enduser.id', event.user?.id),
      ...attr('pengesa.event', JSON.stringify(event)),
    ],
  };
}

function logsBody(resource: KeyValue[], events: SecurityEvent[]): unknown {
  const scope = { name: 'pengesa', version: VERSION };
  const scopeLogs = [{ scope, logRecords: events.map(record) }];
  return { resourceLogs: [{ resource: { attributes: resource }, scopeLogs }] };
}

/**
 * Sends events as OpenTelemetry log records over OTLP/HTTP JSON, batched in
 * the background. Blocks and errors are WARN, flags INFO; the full event is
 * kept in the `pengesa.event` attribute. Throws `PENGESA_CONFIG` for a url
 * that is not http(s). A failed send goes to `onError` and never blocks.
 */
export function otlpSink(options: OtlpSinkOptions): BatchedSink {
  // From a variable that is not set, it is refused below like any other text that is no address.
  const given = String(options.url);
  const base = given.endsWith('/') ? given.slice(0, -1) : given;
  const url = base.endsWith('/v1/logs') ? base : `${base}/v1/logs`;
  const entries = Object.entries({ 'service.name': 'pengesa', ...options.resource });
  const resource = entries.flatMap(([key, value]) => attr(key, value));
  return webhookSink({
    ...options,
    url,
    name: options.name ?? 'otlp',
    format: (events) => logsBody(resource, events),
  });
}
