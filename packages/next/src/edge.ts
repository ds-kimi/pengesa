// Entry for Edge runtimes (proxy/middleware). Must not import Node code.
import type { PengesaConfig } from '@pengesa/core';

export type { PengesaConfig } from '@pengesa/core';
export { isBlockedError } from '@pengesa/core';
export { engineVersion, part } from './part.ts';

/**
 * On the Edge runtime there is no HTTP server to stand in front of and no
 * sink to hook, so this does nothing. It exists so that one
 * `instrumentation.ts` works for both runtimes.
 */
export function register(_config: PengesaConfig = {}, _options: object = {}): void {}

/** On the Edge runtime no database driver runs; returns its argument. */
export function guard<T extends object>(db: T): T {
  return db;
}
