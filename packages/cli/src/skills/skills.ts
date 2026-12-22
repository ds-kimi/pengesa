import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Io } from '../output.ts';
import { insideProject } from '../project/inside.ts';
import type { Consent } from './agree.ts';
import { skillFolders } from './places.ts';
import { addInstructions, copySkills, removeAll } from './steps.ts';

export const SKILLS_HELP: string = `Usage: pengesa skills [--instructions | --remove] [--dir <folder>] [--yes] [--dry-run]

Copies the skills for coding agents into this project: Markdown files that
tell an agent how to set pengesa up, write detectors for this app, and prove
them. Shows what it would write and asks first.

They go to .claude/skills for Claude Code and to .agents/skills for Codex,
Cursor, OpenCode and others: the one this project shows signs of, or both.

  --instructions  Only the block of a few lines in AGENTS.md or CLAUDE.md
                  that has an agent read pengesa/RULES.md before it changes a
                  route. Without this option it is offered once that file
                  exists.
  --remove        Take the skills and the block out. pengesa/ stays.
  --dir           Copy to this folder instead
  --yes           Do not ask
  --dry-run       Show what would be written, write nothing

Exit code 1 when there is nobody to ask and --yes is missing.
`;

const OPTIONS = {
  instructions: { type: 'boolean' },
  remove: { type: 'boolean' },
  dir: { type: 'string' },
  yes: { type: 'boolean', short: 'y' },
  'dry-run': { type: 'boolean' },
  help: { type: 'boolean' },
} as const;

/** `pengesa skills`. */
export async function skills(argv: readonly string[], io: Io, cwd: string): Promise<number> {
  const { values } = parseArgs({ args: [...argv], options: OPTIONS });
  if (values.help) {
    io.out(SKILLS_HELP);
    return 0;
  }
  if (values.instructions && values.remove)
    throw new Error('--instructions and --remove do not go together');
  const consent: Consent = { yes: values.yes ?? false, dryRun: values['dry-run'] ?? false };
  const own = values.dir === undefined ? undefined : [resolve(cwd, values.dir)];
  if (values.remove) return removeAll(cwd, own, io, consent);
  const hasRules = existsSync(join(cwd, 'pengesa/RULES.md'));
  if (values.instructions) {
    if (hasRules) return addInstructions(cwd, io, consent);
    throw new Error(
      'no pengesa/RULES.md yet. The skills pengesa-setup and pengesa-forge write it.',
    );
  }
  const folders = own ?? skillFolders(cwd).map((folder) => insideProject(cwd, folder));
  const code = await copySkills(cwd, folders, io, consent);
  return code === 0 && hasRules ? addInstructions(cwd, io, consent) : code;
}
