import { state } from '../../../runtime/runtime.ts';

// An app can hold two copies of a driver on disk (an ORM that pins its own
// version). A hook name alone would read "active" as soon as one copy is
// called, while queries through the other go unseen; copies are counted
// apart so the report can say so.
const SLOT = 'hook.copies';

/** Per hook: every copy found, and whether a call went through it. */
type Copies = Map<string, Map<string, boolean>>;

function copiesOf(hook: string): Map<string, boolean> {
  const slots = state().slots;
  const all = (slots.get(SLOT) as Copies | undefined) ?? new Map();
  slots.set(SLOT, all);
  const copies = all.get(hook) ?? new Map<string, boolean>();
  all.set(hook, copies);
  return copies;
}

function sync(hook: string, copies: Map<string, boolean>): void {
  const record = state().hooks.get(hook);
  if (!record) return;
  record.copies = copies.size;
  record.copiesSeen = [...copies.values()].filter(Boolean).length;
}

/** Records a copy of the driver behind `hook`, found at `key` (its folder). */
export function addCopy(hook: string, key: string): void {
  const copies = copiesOf(hook);
  if (!copies.has(key)) copies.set(key, false);
  sync(hook, copies);
}

/** Records a call through the copy at `key`. */
export function seeCopy(hook: string, key: string): void {
  const copies = copiesOf(hook);
  if (copies.get(key)) return;
  copies.set(key, true);
  sync(hook, copies);
}
