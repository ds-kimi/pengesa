import type { Rule } from '@pengesa/core';
import { internalHeader } from './internal-header.ts';
import { methodOverride } from './method-override.ts';
import { nullByte } from './null-byte.ts';
import { oversizedHeader } from './oversized-header.ts';

/** Requests that misuse HTTP itself, whatever they carry. */
export const protocolRules: readonly Rule[] = [
  internalHeader,
  methodOverride,
  ...nullByte,
  oversizedHeader,
];
