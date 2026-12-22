import { hookReport } from './runtime/hooks.ts';
import type { Runtime } from './runtime/runtime.ts';

/** One line that says what is on, in the words `doctor` uses. */
export function startupLine(runtime: Runtime): string {
  const { mode, forcedByEnv, warnings } = runtime.config;
  const parts = [`mode ${mode}${forcedByEnv ? ' (forced by PENGESA_MODE)' : ''}`];
  if (mode !== 'off') {
    const { hooks } = hookReport();
    const missing = hooks.filter((hook) => hook.status === 'not-on-disk');
    for (const hook of hooks) {
      if (hook.status !== 'not-on-disk') parts.push(`${hook.name}: ${hook.text}`);
    }
    // Most applications use one driver; the others share one entry.
    if (missing[0]) parts.push(`${missing.map((h) => h.name).join(', ')}: ${missing[0].text}`);
  }
  return [`[pengesa] ${parts.join(' · ')}`, ...warnings.map((w) => `[pengesa] ${w}`)].join('\n');
}
