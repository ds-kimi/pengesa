// The few Web-standard globals core uses, typed here instead of pulling in the
// DOM or Node type libraries. Anything else fails to typecheck, which keeps
// core runnable on Edge runtimes. Reached through `globalThis` so that no
// ambient declaration clashes with the Node types of other packages.

interface WebGlobals {
  TextDecoder: new (
    label?: string,
    options?: { fatal?: boolean; ignoreBOM?: boolean },
  ) => { decode(input?: Uint8Array): string };
  TextEncoder: new () => { encode(input: string): Uint8Array };
  performance?: { now(): number };
  atob(data: string): string;
  /** WHATWG URL parsing, as `fs` and `fetch` apply it. */
  URL: new (
    input: string,
  ) => { hostname: string; pathname: string };
  URLSearchParams: new (init: string) => Iterable<[string, string]>;
  /** Used only by stores and event sinks that speak HTTP, and only when called. */
  fetch?: unknown;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  AbortSignal?: { timeout(ms: number): unknown };
  console: {
    log(...data: unknown[]): void;
    error(...data: unknown[]): void;
  };
}

export const web: WebGlobals = globalThis as unknown as WebGlobals;
