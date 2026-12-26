/**
 * True when `answer`, given by a function of the application that must not
 * wait, is a promise. Nobody awaits it: one that rejects would end the
 * process, and a client can often choose when it does.
 */
export function isUnawaited(answer: unknown): boolean {
  const then = (answer as { then?: unknown } | null | undefined)?.then;
  if (typeof then !== 'function') return false;
  then.call(answer, undefined, () => {});
  return true;
}
