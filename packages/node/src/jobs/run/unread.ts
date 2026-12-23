import { state } from '../../runtime/runtime.ts';
import { isContainer } from '../walk.ts';

const TOLD = 'node.jobs.unread';

/**
 * Says once per process that `untrusted()` read nothing in what it was given.
 * An entity of an ORM looks like a row and is skipped, and the job would be
 * believed to be checked.
 */
export function tellUnread(value: unknown, report: (error: unknown) => void): void {
  const one = Array.isArray(value) ? value.find((item) => item && typeof item === 'object') : value;
  // A date holds no text that a client wrote.
  if (!one || typeof one !== 'object' || isContainer(one) || one instanceof Date) return;
  const { slots } = state();
  if (slots.has(TOLD)) return;
  slots.set(TOLD, true);
  const name = Object.getPrototypeOf(one)?.constructor?.name || 'class';
  report(
    new Error(
      `untrusted() was given an instance of ${name} and marked nothing: it reads texts, lists and ` +
        'plain objects. Give it the fields, or what `.lean()` or `toObject()` returns.',
    ),
  );
}
