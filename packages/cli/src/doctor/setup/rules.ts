import type { StatusSnapshot } from '@pengesa/node/internal';
import { findDetectors } from '../../forge/check/load/find.ts';
import type { Line } from '../../output.ts';
import type { Project } from '../../project/detect.ts';

const REQUEST_RULE = /^(probe|protocol|proto|cve)\.|\.request$/;

/** `install()` alone knows no framework, so it loads no rule that looks at requests. */
export function requestRuleLines(snapshot: StatusSnapshot, project: Project): Line[] {
  if (snapshot.mode === 'off' || snapshot.requestRules !== 0) return [];
  const adapter = project.framework === 'node' ? 'express, fastify, hono, koa' : project.framework;
  const lost = Object.entries(snapshot.config.rules ?? {})
    .filter(([id, to]) => to === 'block' && REQUEST_RULE.test(id))
    .map(([id]) => id);
  const named = lost.length ? ` ${lost.join(', ')} set to 'block' does nothing.` : '';
  return [
    {
      level: lost.length ? 'warn' : 'note',
      text: `no request rules: a scan for /.env or the exploit of a known CVE is not reported.${named} Queries, commands, files and connections are checked all the same. To add them, call pengesa() from pengesa/${adapter} instead of install().`,
    },
  ];
}

/** Entries of `allow` that name a path and no rule: the sink rules are off there too. */
export function allowLines({ config }: StatusSnapshot): Line[] {
  return (config.allow ?? []).flatMap((entry, i): Line[] =>
    entry.rules || entry.path === undefined || /^\/?\*\*$/.test(entry.path)
      ? []
      : [
          {
            level: 'note',
            text: `allow[${i}] skips every rule on ${entry.path}, the checks on queries, commands and files included. Name its rules to keep the others.`,
          },
        ],
  );
}

/** Detectors written for the app that the running app was never given. */
export function unwiredLines(snapshot: StatusSnapshot, project: Project): Line[] {
  if (snapshot.mode === 'off' || snapshot.detectors?.length) return [];
  // One that is set to `off` is not in the snapshot either, and that is a choice.
  const isOff = Object.entries(snapshot.config.rules ?? {}).some(
    ([id, to]) => id.startsWith('app.') && to === 'off',
  );
  const files = isOff ? [] : findDetectors(project.root).map(({ file }) => file);
  if (!files.length) return [];
  return [
    {
      level: 'warn',
      text: `none runs, although the project has ${files.join(', ')}. Pass them where pengesa is installed, in the second argument: { detectors: [...] }.`,
    },
  ];
}
