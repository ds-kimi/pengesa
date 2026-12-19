import { web } from '../web.ts';
import type { SecurityEvent } from './event.ts';

/** Where events go. Sinks may be async; their errors never reach the request. */
export interface EventSink {
  readonly name: string;
  write(event: SecurityEvent): void | Promise<void>;
}

/** One JSON line per event on stdout. Works on every runtime and log drain. */
export function stdoutSink(
  write: (line: string) => void = (line) => web.console.log(line),
): EventSink {
  return {
    name: 'stdout',
    write: (event) => write(JSON.stringify({ pengesa: event })),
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
