import type { SecurityEvent } from '@pengesa/core';

export const ORIGIN = 'https://app.example';

/** Events kept in memory instead of printed. */
export function capture(): {
  events: SecurityEvent[];
  sinks: [{ name: string; write(e: SecurityEvent): void }];
} {
  const events: SecurityEvent[] = [];
  return { events, sinks: [{ name: 'test', write: (event) => void events.push(event) }] };
}

/** A `fetch` that records its calls and answers 200. */
export function recorder(): {
  calls: string[];
  fetch: (input: string | URL | Request) => Promise<Response>;
} {
  const calls: string[] = [];
  return {
    calls,
    fetch: async (input) => {
      calls.push(input instanceof Request ? input.url : String(input));
      return new Response('ok');
    },
  };
}
