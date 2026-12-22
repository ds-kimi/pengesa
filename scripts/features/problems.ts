import { addedProblems, listOn } from './checks/added.ts';
import { changedSince, changesetProblems } from './checks/changesets.ts';
import { claimProblems } from './checks/claims.ts';
import { exampleProblems } from './checks/examples/readme.ts';
import { listProblems } from './checks/parts.ts';
import { features, type Problem, type Read, readFile } from './list.ts';
import { markProblems } from './marks/pages.ts';

export interface Asked {
  /** The branch this work goes to. Default: `main`, where there is one. */
  base?: string | undefined;
  /** The check of a release: nothing may be left as `next`. */
  released?: boolean;
}

/** All that fell behind the code. Empty when the README and the website tell what is there. */
export async function problems(
  { base, released }: Asked = {},
  read: Read = readFile,
): Promise<Problem[]> {
  const changed = changedSince(base ?? 'main');
  if (!changed && base) return [`There is no ${base} to compare with. Fetch it first.`];
  return [
    ...listProblems(read, released),
    ...markProblems(read),
    ...claimProblems(read),
    ...changesetProblems(changed ?? [], read),
    ...addedProblems(listOn(base ?? 'main') ?? features(read), read),
    ...(await exampleProblems(read)),
  ];
}
