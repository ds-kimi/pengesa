import { blocks } from '../../../../tests/support/docs.ts';
import type { Problem, Read } from '../../list.ts';
import { PAGE } from './kinds/failed.ts';
import { forgeProblems } from './kinds/forge.ts';
import { namedProblems } from './kinds/named.ts';
import { initProblems, startProblems } from './kinds/start.ts';

/** Runs what the README tells people to run. */
export async function exampleProblems(read: Read): Promise<Problem[]> {
  const all = blocks(read(PAGE));
  const ran = await Promise.all([forgeProblems(all, read), initProblems(all), startProblems(all)]);
  return [...ran.flat(), ...namedProblems(all, read)];
}
