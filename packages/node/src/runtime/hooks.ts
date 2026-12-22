import { count, type HookRecord, type HookStatus } from '@pengesa/core';
import { noteReached } from './routes/reached.ts';
import { state } from './runtime.ts';

/** Records that a hook was put in place, or that its target was not found. */
export function markHook(name: string, status: Exclude<HookStatus, 'active'>): void {
  const hooks = state().hooks;
  const known = hooks.get(name);
  if (known && known.status !== 'not-on-disk') return;
  hooks.set(name, { name, status, calls: known?.calls ?? 0 });
}

/** Records a real call through a hook. Only this makes a hook `active`. */
export function markSeen(name: string): void {
  const hooks = state().hooks;
  const record = hooks.get(name) ?? { name, status: 'installed', calls: 0 };
  record.status = 'active';
  record.calls++;
  hooks.set(name, record);
  if (name !== 'http.dispatch') noteReached(name);
}

/** Counts a sink call that ran outside any request. */
export function countNoContext(): void {
  count(state(), 'sink.no-context');
}

/** The state of a hook in the words used everywhere it is shown. */
export function describeHook(record: HookRecord): string {
  const { copies = 1, copiesSeen = copies } = record;
  const unseen = copiesSeen < copies ? `; ${copies} copies on disk, ${copiesSeen} seen` : '';
  if (record.status === 'active') return `active (${record.calls} calls seen${unseen})`;
  if (record.status === 'installed') return 'installed, not yet seen';
  return 'not on disk: bundled or not installed; use guard()';
}

export interface HookReport {
  hooks: Array<HookRecord & { text: string }>;
  /** Sink calls that ran with no request context, and so were not checked. */
  callsWithoutContext: number;
}

/** What is hooked and what has really been called, for startup and `doctor`. */
export function hookReport(): HookReport {
  const shared = state();
  return {
    hooks: [...shared.hooks.values()].map((r) => ({ ...r, text: describeHook(r) })),
    callsWithoutContext: shared.counters.get('sink.no-context') ?? 0,
  };
}
