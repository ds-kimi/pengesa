import { monotonicNow } from '@pengesa/core';
import type { CapturedBody, RequestPart } from './types.ts';

/**
 * Time a body may take to be read again and again while it arrives. An
 * application that opens a file for each part of an upload makes a call after
 * each piece, and a client can send thousands of pieces in one packet.
 */
const READ_MS = 250;
/** Past that time it is read again when it has this much more: the readings then add up to a few whole ones. */
const GROWTH = 1.25;

/** Runs `work`, which reads `body`, and takes note of the time while more of it is to come. */
export function clocked<T>(body: CapturedBody, work: () => T): T {
  if (!body.arriving) return work();
  const start = monotonicNow();
  try {
    return work();
  } finally {
    body.readMs = (body.readMs ?? 0) + monotonicNow() - start;
  }
}

/** True when what came after `read` has to wait. Never once the body is whole. */
export function isTooSoon(body: CapturedBody, read: RequestPart): boolean {
  if (!body.arriving || body.truncated || (body.readMs ?? 0) < READ_MS) return false;
  return body.bytes < read.bytes * GROWTH;
}
