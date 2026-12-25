// What the framework adapters of this repository need from the sink layer,
// kept out of the public `pengesa/node` entry so it can change freely.
export { warnDifferent } from './again.ts';
export { requestOf } from './context/candidates.ts';
export { createContext } from './context/context.ts';
export { detectRequest } from './detectors/request.ts';
export { handleRequest } from './dispatch/handle.ts';
export { respondBlocked } from './dispatch/respond.ts';
export type { RouteRecord } from './runtime/routes/record.ts';
export { getRuntime, type Runtime } from './runtime/runtime.ts';
export type { StatusSnapshot } from './runtime/status/snapshot.ts';
export { statusFileFor } from './runtime/status-file.ts';
export { reportSinkMatch } from './sinks/report.ts';
export { blocksNothing, type RuleInUse, rulesInUse } from './startup.ts';
export type { ProtectionReport } from './tenant/protection/tell/report.ts';
