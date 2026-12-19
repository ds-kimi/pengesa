import type { Rule } from '@pengesa/core';
import { scannerAgent } from './agents.ts';
import { cms, dotenv, secrets, serverTools, vcs } from './paths.ts';

/** Requests made to find out what a server runs or leaks. */
export const probeRules: readonly Rule[] = [dotenv, vcs, secrets, cms, serverTools, scannerAgent];
