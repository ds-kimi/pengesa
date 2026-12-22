import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** What Claude Code reads, and what the other agents read. Neither reads both. */
export const CLAUDE = '.claude/skills';
export const SHARED = '.agents/skills';

const OTHERS = ['.agents', '.codex', '.cursor', '.opencode', 'AGENTS.md'];

/** The folders to copy into: those of the agents this project shows signs of, else both. */
export function skillFolders(root: string): string[] {
  const has = (names: readonly string[]) => names.some((name) => existsSync(join(root, name)));
  const claude = has(['.claude', 'CLAUDE.md']);
  const others = has(OTHERS);
  if (claude === others) return [SHARED, CLAUDE];
  return [claude ? CLAUDE : SHARED];
}
