import { VERSION } from '@pengesa/core';

export type { PengesaConfig } from '@pengesa/core';
export { isBlockedError } from '@pengesa/core';
export {
  currentContext,
  type RequestContext,
  runWithContext,
} from './context/context.ts';
export { DEFAULT_EVENTS_FILE, type FileSinkOptions, fileSink } from './events/file.ts';
export { type InstallOptions, install } from './install.ts';
export { guardJob } from './jobs/guard-job.ts';
export { guardTool } from './jobs/tool/guard-tool.ts';
export { untrusted } from './jobs/untrusted.ts';
export { describeHook, type HookReport, hookReport } from './runtime/hooks.ts';
export type { Runtime } from './runtime/runtime.ts';
export { guard } from './sinks/db/guard.ts';
export { setTenant, withoutTenant } from './tenant/set-tenant.ts';
export { type PengesaUser, setUser } from './user/set-user.ts';

/** Name of this part of pengesa, as shown by `pengesa doctor`. */
export const part: string = 'node';

/** Version of the engine this part was built with. */
export const engineVersion: string = VERSION;
export { startupLine } from './startup.ts';
