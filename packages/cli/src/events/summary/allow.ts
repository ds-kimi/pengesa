import { allowEntryFor, allowSource, type SecurityEvent } from '@pengesa/core';

/** The allow entry for a false positive on this event, as config source text. */
export function allowSnippet(event: SecurityEvent): string | undefined {
  const entry = allowEntryFor(event);
  return entry && allowSource(entry);
}
