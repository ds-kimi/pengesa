// The few Web-standard globals core uses, typed here instead of pulling in the
// DOM or Node type libraries. Anything else fails to typecheck, which keeps
// core runnable on Edge runtimes. Reached through `globalThis` so that no
// ambient declaration clashes with the Node types of other packages.

interface WebGlobals {
  TextDecoder: new (
    label?: string,
    options?: { fatal?: boolean },
  ) => { decode(input?: Uint8Array): string };
  performance?: { now(): number };
  atob(data: string): string;
  /** Used only by stores that speak HTTP (Upstash), and only when called. */
  fetch?: unknown;
  console: {
    log(...data: unknown[]): void;
    error(...data: unknown[]): void;
  };
}

export const web: WebGlobals = globalThis as unknown as WebGlobals;
