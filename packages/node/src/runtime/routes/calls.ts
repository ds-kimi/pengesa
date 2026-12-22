import type { SqlCheckOptions } from '@pengesa/core';
import { currentContext, type RequestContext } from '../../context/context.ts';
import { state } from '../runtime.ts';

/** Distinct queries, and distinct hosts, remembered for one request. */
export const MAX_CALLS = 50;

/** The queries and hosts of one request, kept until its response is sent. */
export interface Calls {
  /** By query text; undefined for one a check reported, which is not the app's own. */
  queries: Map<string, SqlCheckOptions | undefined>;
  /** By `host:port`. */
  hosts: Map<string, { host: string; port: number | undefined }>;
  /** True once a query was left out. */
  full: boolean;
}

const RECORDING = 'node.routes.recording';

/**
 * Starts keeping the queries and hosts of each request. Called when a status
 * file is written, and only then: nobody reads them in an application that
 * keeps none, and a query costs a few microseconds to read.
 */
export function recordCalls(): void {
  state().slots.set(RECORDING, true);
}

export function isRecording(): boolean {
  return state().slots.get(RECORDING) === true;
}

function callsOf(context: RequestContext | undefined): Calls | undefined {
  if (!context || context.job !== undefined || !isRecording()) return undefined;
  context.calls ??= { queries: new Map(), hosts: new Map(), full: false };
  return context.calls;
}

/**
 * Remembers a query of the request being served. `options` is left out for
 * one that a check reported: it stays out of the inventory however often it
 * runs, since a shape an attack produced must not be taken for the app's.
 */
export function noteQuery(sql: string, options?: SqlCheckOptions): void {
  const calls = callsOf(currentContext());
  if (!calls || (options && calls.queries.has(sql))) return;
  if (calls.queries.size >= MAX_CALLS && !calls.queries.has(sql)) calls.full = true;
  else calls.queries.set(sql, options);
}

/** Remembers a host the request led the application to connect to. */
export function noteHost(
  context: RequestContext | undefined,
  host: string,
  port: number | undefined,
): void {
  const hosts = callsOf(context)?.hosts;
  if (!hosts || hosts.size >= MAX_CALLS) return;
  hosts.set(port === undefined ? host : `${host}:${port}`, { host, port });
}
