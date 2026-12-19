import { PengesaError } from '../../errors.ts';
import { web } from '../../web.ts';
import { EVENT_SCHEMA, type SecurityEvent } from '../event.ts';
import { type BatchedSink, type BatchOptions, batchSink } from './batch.ts';
import { chatMessage } from './chat.ts';

/** The part of `fetch` the sink uses. */
export type WebhookFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: unknown },
) => Promise<{ ok: boolean; status: number }>;

export interface WebhookSinkOptions extends BatchOptions {
  /** Endpoint that receives a POST per batch. http or https. */
  url: string;
  /**
   * Body of each POST. `json` (default): `{ schema, events }`. `slack` and
   * `discord`: a short message for their incoming webhooks. A function
   * receives the batch and returns the JSON body.
   */
  format?: 'json' | 'slack' | 'discord' | ((events: SecurityEvent[]) => unknown);
  /** Sent as `Authorization: Bearer <secret>`. The dashboard ingest port requires it. */
  secret?: string;
  headers?: Record<string, string>;
  /** A send that takes longer is abandoned and reported. Default 5000 ms. */
  timeoutMs?: number;
  /** Name in error reports. Default `webhook`, `slack` or `discord`. */
  name?: string;
  /** Default: the runtime's `fetch`. */
  fetch?: WebhookFetch;
}

function bodyOf(format: WebhookSinkOptions['format'], events: SecurityEvent[]): unknown {
  if (typeof format === 'function') return format(events);
  if (format === 'slack' || format === 'discord') return chatMessage(format, events);
  return { schema: EVENT_SCHEMA, events };
}

/**
 * Sends events to an HTTP endpoint in batches, in the background. Throws
 * `PENGESA_CONFIG` for a url that is not http(s). A non-2xx answer is
 * reported through `onError`; the request that raised the event is never
 * affected.
 */
export function webhookSink(options: WebhookSinkOptions): BatchedSink {
  if (!/^https?:\/\/[^/]/i.test(options.url)) {
    throw new PengesaError('PENGESA_CONFIG', 'webhook url must start with http:// or https://');
  }
  const { url, format = 'json', secret, timeoutMs = 5000 } = options;
  const name =
    options.name ?? (typeof format === 'string' && format !== 'json' ? format : 'webhook');
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...options.headers,
  };
  if (secret) headers.authorization = `Bearer ${secret}`;
  const send = async (events: SecurityEvent[]): Promise<void> => {
    const post = options.fetch ?? (web.fetch as WebhookFetch);
    const res = await post(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyOf(format, events)),
      signal: web.AbortSignal?.timeout(timeoutMs),
    });
    if (!res.ok) throw new PengesaError('PENGESA_SINK', `sink ${name}: HTTP ${res.status}`);
  };
  return batchSink(name, send, options);
}

/** A Slack incoming webhook. Short alert lines; the JSON event stays the record. */
export function slackSink(
  url: string,
  options: Omit<WebhookSinkOptions, 'url' | 'format'> = {},
): BatchedSink {
  return webhookSink({ ...options, url, format: 'slack' });
}

/** A Discord webhook, with mentions switched off. */
export function discordSink(
  url: string,
  options: Omit<WebhookSinkOptions, 'url' | 'format'> = {},
): BatchedSink {
  return webhookSink({ ...options, url, format: 'discord' });
}
