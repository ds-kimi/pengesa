import type { PengesaConfig } from '@pengesa/core';
import { type InstallOptions, install } from '@pengesa/node';

/**
 * Installs pengesa in a Next.js server. Call it from `register()` in
 * `instrumentation.ts`:
 *
 *     import { register as pengesa } from 'pengesa/next';
 *     export function register() {
 *       pengesa({ mode: 'monitor' });
 *     }
 *
 * It puts the request layer in front of the HTTP server and hooks the
 * sinks, before Next handles its first request. On the Edge runtime it does
 * nothing: there the import resolves to a build without Node code.
 */
export function register(config: PengesaConfig = {}, options: InstallOptions = {}): void {
  const runtime = process.env.NEXT_RUNTIME;
  if (runtime !== undefined && runtime !== 'nodejs') return;
  install(config, options);
}
