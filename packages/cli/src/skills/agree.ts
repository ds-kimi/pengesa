import type { Io } from '../output.ts';

/** How the command may go on: ask, take it as a yes, or only show. */
export interface Consent {
  yes: boolean;
  dryRun: boolean;
}

/** `cannot-ask` is told apart from a no: a script has to notice that nothing was done. */
export type Answer = 'yes' | 'no' | 'cannot-ask';

/** Asks before anything is written. What it is about was printed just before. */
export async function agree(question: string, io: Io, { yes, dryRun }: Consent): Promise<Answer> {
  if (dryRun) {
    io.out('\n  Dry run: nothing written.\n');
    return 'no';
  }
  if (yes) return 'yes';
  if (!io.ask) {
    io.err('\n  Nothing written: no terminal to ask on. Run it again with --yes to agree.\n');
    return 'cannot-ask';
  }
  const answer = await io.ask(`\n  ${question}`);
  if (!answer) io.out('  Nothing written.\n');
  return answer ? 'yes' : 'no';
}
