import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

/** The ids a file of detectors writes down. One that builds them in another way names none. */
function idsIn(root: string, file: string): string[] {
  const text = readFileSync(join(root, file), 'utf8');
  return [...text.matchAll(/['"`](app\.[\w.-]{1,100})['"`]/g)].map(([, id]) => id as string);
}

/** Detectors written for the app that the running app was never given. */
export function unwiredLines(snapshot: StatusSnapshot, project: Project): Line[] {
  if (snapshot.mode === 'off') return [];
  const rules = snapshot.config.rules ?? {};
  // One that is set to `off` is not in the snapshot either, and that is a choice.
  const off = Object.keys(rules).filter((id) => id.startsWith('app.') && rules[id] === 'off');
  const running = (snapshot.detectors ?? []).map(({ id }) => id);
  const known = new Set([...running, ...off]);
  const files = findDetectors(project.root)
    .map(({ file }) => file)
    .filter((file) => {
      const ids = idsIn(project.root, file);
      return ids.length ? !ids.some((id) => known.has(id)) : !known.size;
    });
  if (!files.length) return [];
  const [subject, them] = running.length
    ? [`${files.join(', ')}: not among the detectors that run.`, files.length > 1 ? 'them' : 'it']
    : [`none runs, although the project has ${files.join(', ')}.`, 'them'];
  return [
    {
      level: 'warn',
      text: `${subject} Pass ${them} where pengesa is installed, in the second argument: { detectors: [...] }.`,
    },
  ];
}
