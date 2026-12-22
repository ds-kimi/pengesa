import { web } from '../web.ts';
import type { SecurityEvent } from './event.ts';

/** Where events go. Sinks may be async; their errors never reach the request. */
export interface EventSink {
  readonly name: string;
  write(event: SecurityEvent): void | Promise<void>;
}

/**
 * What JSON leaves as it is and a terminal acts on: C1 controls, which start
 * an escape sequence in one character, line separators and text direction.
 */
const ACTS = /[\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g;
const escaped = (sign: string) => `\\u${sign.charCodeAt(0).toString(16).padStart(4, '0')}`;

/** One JSON line per event on stdout. Works on every runtime and log drain. */
export function stdoutSink(
  write: (line: string) => void = (line) => web.console.log(line),
): EventSink {
  return {
    name: 'stdout',
    write: (event) => write(JSON.stringify({ pengesa: event }).replace(ACTS, escaped)),
  };
}

/**
 * Sends an event to every sink. A sink that throws or rejects is reported
 * through `onError` and the others still run.
 */
export async function emitEvent(
  sinks: readonly EventSink[],
  event: SecurityEvent,
  onError: (sink: string, error: unknown) => void = () => {},
): Promise<void> {
  await Promise.all(
    sinks.map(async (sink) => {
      try {
        await sink.write(event);
      } catch (error) {
        onError(sink.name, error);
      }
    }),
  );
}
