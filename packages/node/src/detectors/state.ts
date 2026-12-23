import { type Finding, JOB_METHOD, type NormalizedRequest } from '@pengesa/core';
import { requestOf } from '../context/candidates.ts';
import type { RequestContext } from '../context/context.ts';
import { state } from '../runtime/runtime.ts';
import type { HandedFor } from '../sinks/memory/handed.ts';
import { tenantOf } from '../tenant/set-tenant.ts';

/** What the detectors already did for one request. */
export interface Detected {
  /** True until the body has arrived: `request` detectors wait for it. */
  waiting: boolean;
  /** To call when the handler begins to answer; true when it was answered in its place. */
  beforeAnswer?: () => boolean;
  /** True once the `request` detectors ran, which they do once. */
  done: boolean;
  /** Why a `request` detector refused this request. */
  refused: Finding | undefined;
  /** Files and hosts already looked at, with the error when refused. */
  calls: Map<string, Error | undefined>;
  /** The last query looked at; a driver passes one through several hooks. */
  query?: { sql: string; values: unknown; copy: readonly unknown[]; found: Finding | undefined };
  /** Queries an ORM is sending, checked before its driver sees them. */
  handed?: Set<HandedFor>;
  /** Who and what the answers in `calls` and `query` were given for. */
  about?: { request: NormalizedRequest; user: string | undefined; tenant: string | undefined };
}

/** The detectors' notes on `context`, made on first use. */
export function detectedOf(context: RequestContext): Detected {
  context.detected ??= { waiting: false, done: false, refused: undefined, calls: new Map() };
  return context.detected;
}

/**
 * The notes on `context`, without the answers of another moment: a check that
 * lets everybody read a file until `setUser` was called, or before the body
 * was there, has to be asked again after it.
 */
export function answersOf(context: RequestContext): Detected {
  const detected = detectedOf(context);
  const { about } = detected;
  const tenant = tenantOf(context);
  const now = { request: requestOf(context), user: context.user?.id, tenant };
  if (about?.request === now.request && about.user === now.user && about.tenant === tenant)
    return detected;
  detected.about = now;
  detected.calls.clear();
  delete detected.query;
  return detected;
}

const OUTSIDE = 'node.detectors.outside';

/**
 * Stands for "no request and no job": what the process does at startup, or
 * in a timer that `guardJob()` does not wrap. Reported as `JOB /`.
 */
export function outside(): RequestContext {
  const slots = state().slots;
  let context = slots.get(OUTSIDE) as RequestContext | undefined;
  if (!context) {
    const body = { chunks: [], bytes: 0, truncated: false };
    context = { head: { method: JOB_METHOD, url: '/' }, res: undefined, body, job: '' };
    slots.set(OUTSIDE, context);
  }
  return context;
}
