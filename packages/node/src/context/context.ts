import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Candidate, Finding, NormalizedRequest, RequestLike, UserValue } from '@pengesa/core';
import type { Detected } from '../detectors/state.ts';
import type { Calls } from '../runtime/routes/calls.ts';
import { contextStore } from '../runtime/runtime.ts';
import type { Passed, PassedSql } from '../sinks/memory/passed.ts';
import type { CapturedBody, RequestPart } from './request/types.ts';

export type { CapturedBody, PastRead, RequestPart } from './request/types.ts';

/** The tenant check of one query, with what it answered. */
export interface TenantChecked {
  sql: string;
  tenant: string;
  /** The values as passed, and what they held then: the caller may change them. */
  values: unknown;
  held: readonly unknown[];
  refused: Finding | undefined;
}

/** What pengesa knows about the request being served, kept for its whole life. */
export interface RequestContext {
  readonly head: RequestLike;
  /** Absent when the context was not started at HTTP dispatch. */
  readonly res: ServerResponse | undefined;
  readonly body: CapturedBody;
  /** The request as Node received it; absent outside HTTP dispatch. */
  readonly incoming?: IncomingMessage;
  /** Where this server received the request; absent outside HTTP dispatch. */
  readonly local?: { address: string | undefined; port: number | undefined };
  /** True once it is over; without it, `res` says so. */
  readonly ended?: () => boolean;
  /** Set for a context started by `guardJob()`: its name, and no HTTP request. */
  readonly job?: string;
  /** For a tool in `guardTool()`: the texts a model gave it, which may name a file from the root. */
  given?: ReadonlySet<string>;
  /** For a job started while a request goes on, or by such a job: the values of the request. */
  readonly inherited?: readonly UserValue[];
  /** That request, for the values past those kept. */
  readonly inheritedPart?: RequestPart;
  /** For the same job: what that request and the jobs before marked, newest first; at most 1,000. */
  readonly markedBefore?: readonly UserValue[];
  /** For a WebSocket message: its handshake, where the user of the socket is kept. */
  readonly handshake?: RequestContext;
  /** The WebSocket messages completed by the read whose listeners run in this context. */
  readonly messages?: readonly string[];
  /**
   * Values handed to `untrusted()`, checked like the request's own: the
   * client wrote them earlier. Keyed by text, oldest first; at most 1,000.
   */
  stored?: Map<string, UserValue>;
  /** Changes whenever the set of stored texts changes. */
  storedVersion?: number;
  /** True once one `untrusted()` call was given more values than are kept. */
  storedFull?: boolean;
  /** Values computed from the head and the body captured at that time. */
  cache?: {
    /** The request alone, before any stored value. */
    base: RequestPart;
    /** `storedVersion` when the values were computed. */
    stored: number;
    /** Every value of the request, its stored values included. */
    values: readonly UserValue[];
    request: NormalizedRequest;
    candidates: readonly Candidate[];
    /** True when the request holds input that nothing here can read. */
    incomplete: boolean;
  };
  /** True while part of the body waits to be read: it arrives in too many pieces. */
  behind?: boolean;
  /** Set once the request was reported for carrying untracked input. */
  untrackedReported?: { refused: Finding | undefined };
  /**
   * Last query that was checked and allowed to run. A driver passes the same
   * text through several hooked methods; it is checked and reported once.
   */
  lastPassedSql?: PassedSql;
  /** Outbound connections made for this request. */
  outbound?: {
    /** By `host|address|port`, the error when refused: reported once, and a retry is refused again. */
    checked: Map<string, Error | undefined>;
    /** Connections no value known so far had a say in. */
    passed?: Passed;
    /** Hosts that a response from a host the request named redirected to. */
    redirects: Candidate[];
    /** Addresses that a name the request chose was resolved to by the application. */
    resolved: Candidate[];
  };
  /** Programs not on `commands.allow`, with the error when refused: reported once, and a retry is refused again. */
  programs?: Map<string, Error | undefined>;
  /** Set once pengesa answered the request itself (a block or a rate limit). */
  refused?: boolean;
  /** Set by `setUser`: only the id. */
  user?: { id: string };
  /** The user id whose deny-list check was reported, and its finding when it blocks. */
  userChecked?: string;
  userDenied?: Finding | undefined;
  /** The user whose rate limits this request was counted against, settled once it was. */
  userCounted?: { id: string; done: Promise<void> };
  /** Set by `setTenant`: the tenant queries must stay within. */
  tenant?: string;
  /** Of a job: the user and the tenant of what it was started from. They are its own in a tool only. */
  startedBy?: Pick<RequestContext, 'user' | 'userChecked' | 'userDenied' | 'tenant'>;
  /** The last query whose tenant filter was checked, so one call is reported once. */
  tenantChecked?: TenantChecked;
  /** Hooks of the dangerous calls this request made, for the routes inventory. */
  reached?: Set<string>;
  /** The queries and hosts of this request, for the same inventory. */
  calls?: Calls;
  /**
   * File paths the request decided, with the error when one was refused: one
   * open goes through several hooked functions, and a retry is refused again.
   */
  pathsChecked?: Map<string, Error | undefined>;
  /** File paths no value known so far had a say in. */
  pathsPassed?: Passed;
  /** What the application's detectors did for this request. */
  detected?: Detected;
}

/** The context of a request a Node HTTP server received; no `res` when it asks for an `upgrade`. */
export function createContext(req: IncomingMessage, res?: ServerResponse): RequestContext {
  // Express and `koa-mount` cut the prefix off `url` for what is mounted under a path.
  const { originalUrl } = req as { originalUrl?: unknown };
  const head: RequestLike = {
    method: req.method ?? 'GET',
    url: typeof originalUrl === 'string' ? originalUrl : (req.url ?? '/'),
    headers: req.headers,
    socketIp: req.socket?.remoteAddress,
  };
  const local = { address: req.socket?.localAddress, port: req.socket?.localPort };
  return { head, res, local, incoming: req, body: { chunks: [], bytes: 0, truncated: false } };
}

/** The context of the request being served, or undefined outside a request. */
export function currentContext(): RequestContext | undefined {
  return contextStore().getStore();
}

/** Runs `fn` inside a request context. Sinks called from it see the request. */
export function runWithContext<T>(context: RequestContext, fn: () => T): T {
  return contextStore().run(context, fn);
}
