import { clientKey, type EventSink, JOB_METHOD, type Reviewer } from '@pengesa/core';
import { quietly } from '../detectors/quiet.ts';
import { contextStore } from '../runtime/runtime.ts';

/** Runs `work` as nobody's request: what a reviewer calls is not the client's doing. */
export function apart<T>(work: () => T): T {
  return contextStore().exit(() => quietly(work));
}

/**
 * The sink that shows a reviewer what was reported and let through. Blocked
 * requests are left out, and so are jobs and clients without an address.
 */
export function reviewSink(reviewer: Reviewer): EventSink {
  return {
    name: 'reviewer',
    write(event) {
      const { ip, method } = event.request;
      if (event.type !== 'flag' || ip === undefined || method === JOB_METHOD) return;
      apart(() => reviewer.observe(clientKey(ip), event));
    },
  };
}
