import type { Candidate } from '@pengesa/core';

/**
 * What was looked at and found clean, and the values it was compared with.
 * It says nothing about values that come later: a client can send its head,
 * wait until the application called a service of its own, and only then send
 * a body that names the same service.
 */
export interface Passed {
  against: readonly Candidate[];
  keys: Set<string>;
}

/** The last query found clean, how it was read, and the values it was compared with. */
export interface PassedSql {
  sql: string;
  dialect: string;
  backslash: boolean | undefined;
  against: readonly Candidate[];
}

/** `passed` while the request still has the values `against`, else an empty memory. */
export function passedFor(passed: Passed | undefined, against: readonly Candidate[]): Passed {
  return passed?.against === against ? passed : { against, keys: new Set() };
}
