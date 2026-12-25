import type { ProtectionReport, StatusSnapshot } from '@pengesa/node/internal';
import type { Line } from '../../../output.ts';

/** Names shown before the rest is a number. */
const SHOWN = 10;

function named(names: readonly string[]): string {
  const more = names.length - SHOWN;
  return names.slice(0, SHOWN).join(', ') + (more > 0 ? ` and ${more} more` : '');
}

function linesOf({ role, held, problems, unverified }: ProtectionReport): Line[] {
  const lines: Line[] = [];
  if (held.length)
    lines.push({
      level: 'ok',
      text: `${role ? `role ${role}: ` : ''}row-level security is on for ${held.length} table(s) used: ${named(held)}.`,
    });
  for (const { reason, sure, repair } of problems)
    lines.push({ level: sure ? 'warn' : 'note', text: `${reason}.${repair ? ` ${repair}` : ''}` });
  for (const why of unverified) lines.push({ level: 'note', text: `not verified: ${why}.` });
  return lines;
}

/** With `tenant.setting`: whether the database holds the app to its tenant, as it said itself. */
export function protectionLines({ protection, mode }: StatusSnapshot): Line[] {
  return mode === 'off' ? [] : (protection ?? []).flatMap(linesOf);
}
