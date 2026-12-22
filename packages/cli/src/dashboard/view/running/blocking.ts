import { blocksNothing, rulesInUse } from '@pengesa/node/internal';
import { type Html, html } from '../html.ts';
import type { AppStatus } from './detectors.ts';

/** The warning of `doctor` for an app in mode `block` where no detection rule blocks. */
export function blockingNotice(app: AppStatus | undefined): Html | undefined {
  if (!app?.hooks) return undefined;
  const { mode, forcedByEnv, config } = app;
  const rules = rulesInUse(app.hooks, { mode, forcedByEnv, rules: config?.rules ?? {} });
  const text = blocksNothing(mode, rules);
  return text ? html`<p class="notice" role="note">${text}.</p>` : undefined;
}
