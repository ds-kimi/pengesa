import type { PengesaConfig } from '@pengesa/core';
import { type InstallOptions, install } from '@pengesa/node';
import { rulesFor } from '@pengesa/rules';
import { installedVersions } from './versions.ts';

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
 * sinks, before Next handles its first request. The request layer runs the
 * default rule pack for the version of Next installed, so the rule for a
 * vulnerability that version has fixed is left out; pass `rules` to choose
 * your own. On the Edge runtime it does nothing: there the import resolves
 * to a build without Node code.
 */
export function register(config: PengesaConfig = {}, options: InstallOptions = {}): void {
  const runtime = process.env.NEXT_RUNTIME;
  if (runtime !== undefined && runtime !== 'nodejs') return;
  const rules = options.rules ?? rulesFor(installedVersions(options.root));
  install(config, { ...options, rules });
}
