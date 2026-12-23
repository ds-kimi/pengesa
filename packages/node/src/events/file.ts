import { appendFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { type BatchedSink, type BatchOptions, batchSink, type SecurityEvent } from '@pengesa/core';
import { rotate } from './rotate.ts';

/** Where `fileSink()` writes and `pengesa dashboard` reads, from the app folder. */
export const DEFAULT_EVENTS_FILE = '.pengesa/events.jsonl';

export interface FileSinkOptions extends BatchOptions {
  /** Default `.pengesa/events.jsonl`, from the working directory. */
  path?: string;
  /** Size at which the file is rotated. Default 10 MiB. */
  maxBytes?: number;
  /** Rotated files kept (`events.jsonl.1` ...). Default 5. */
  keep?: number;
}

/**
 * Appends events to a JSON Lines file, one `{"pengesa": event}` per line,
 * the same shape as the stdout lines, so `pengesa dashboard` and
 * `pengesa report` read either. Writes are batched off the request path.
 * The file is created readable by its owner only: events hold attack
 * payloads and client addresses.
 */
export function fileSink(options: FileSinkOptions = {}): BatchedSink {
  const path = resolve(options.path ?? DEFAULT_EVENTS_FILE);
  const { maxBytes = 10 * 1024 * 1024, keep = 5 } = options;
  const send = async (events: SecurityEvent[]): Promise<void> => {
    // At each batch: a clean-up may remove the folder of a running server.
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    const text = events.map((event) => `${JSON.stringify({ pengesa: event })}\n`).join('');
    await rotate(path, Buffer.byteLength(text), maxBytes, keep);
    await appendFile(path, text, { mode: 0o600 });
  };
  return batchSink('file', send, options);
}
