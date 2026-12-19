import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Candidate, NormalizedRequest, RequestLike } from '@pengesa/core';
import { contextStore } from '../runtime/runtime.ts';

/** The part of the request body captured so far. */
export interface CapturedBody {
  chunks: Buffer[];
  bytes: number;
  truncated: boolean;
}

/** What pengesa knows about the request being served, kept for its whole life. */
export interface RequestContext {
  readonly head: RequestLike;
  /** Absent when the context was not started at HTTP dispatch. */
  readonly res: ServerResponse | undefined;
  readonly body: CapturedBody;
  /** Values computed from the head and the body captured at that time. */
  cache?: {
    bytes: number;
    request: NormalizedRequest;
    candidates: readonly Candidate[];
    /** True when the request holds input that is in none of the candidates. */
    incomplete: boolean;
  };
  /** Set once the request was reported for carrying untracked input. */
  untrackedReported?: boolean;
  /**
   * Last query that was checked and allowed to run. A driver passes the same
   * text through several hooked methods; it is checked and reported once.
   */
  lastPassedSql?: string;
}

/** Starts a context for a request received by a Node HTTP server. */
export function createContext(req: IncomingMessage, res: ServerResponse): RequestContext {
  const head: RequestLike = {
    method: req.method ?? 'GET',
    url: req.url ?? '/',
    headers: req.headers,
    socketIp: req.socket?.remoteAddress,
  };
  return { head, res, body: { chunks: [], bytes: 0, truncated: false } };
}

/** The context of the request being served, or undefined outside a request. */
export function currentContext(): RequestContext | undefined {
  return contextStore().getStore();
}

/** Runs `fn` inside a request context. Sinks called from it see the request. */
export function runWithContext<T>(context: RequestContext, fn: () => T): T {
  return contextStore().run(context, fn);
}
