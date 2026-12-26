import { isQuiet, quietStore } from './quiet.ts';

/**
 * Runs `work` as a call of the application. A client library may write a
 * request from the callback of a socket that was opened to send an event.
 */
export function outLoud<T>(work: () => T): T {
  return isQuiet() ? quietStore().run(undefined as never, work) : work();
}
