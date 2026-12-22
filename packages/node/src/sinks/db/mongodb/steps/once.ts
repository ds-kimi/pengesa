import type { AnyMethod } from '../../../patched.ts';

// `findOne` calls `find`, and `countDocuments` calls `aggregate`, before they
// return: one call of the application passes two wrappers, and is reported once.
let inside = false;

/** True in a method of the driver that another one, already checked, called. */
export function isInside(): boolean {
  return inside;
}

/** Makes a call that was checked; what the driver calls meanwhile is part of it. */
export function callOnce(original: AnyMethod, self: unknown, args: unknown[]): unknown {
  inside = true;
  try {
    return original.apply(self, args);
  } finally {
    inside = false;
  }
}
