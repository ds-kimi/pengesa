import type { PengesaConfig } from '@pengesa/core';
import { currentContext } from '@pengesa/node';
import { getRuntime, warnDifferent } from '@pengesa/node/internal';
import type { ProxyOptions } from '../../proxy/with-pengesa.ts';

// The comparison is made once for each configuration, not at every request.
const compared = new WeakSet<PengesaConfig>();

/**
 * Whether dispatch already inspected the request `proxy.ts` is called for. It
 * did so with the configuration of `register()`, so a `restrict` that only the
 * proxy was given protects nothing there: that is reported, once per process.
 */
export function seenAtDispatch(config: PengesaConfig, options: ProxyOptions): boolean {
  if (!currentContext()) return false;
  const runtime = getRuntime();
  if (runtime && !compared.has(config)) {
    compared.add(config);
    warnDifferent(runtime, config, options);
  }
  return true;
}
