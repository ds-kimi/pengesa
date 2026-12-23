import { parseArgs } from 'node:util';
import { type Io, type Line, section } from '../output.ts';
import { detectProject, type Project } from '../project/detect.ts';
import { runtimeSections, type Section } from './running.ts';
import { readStatus } from './status.ts';
import { versionLines } from './versions.ts';

export const DOCTOR_HELP = `Usage: pengesa doctor [--status <file>]

Checks the app in the current folder: installed versions against the
advisories pengesa has rules for, and, from the running app, which hooks
have seen a real call, sink calls with no request, mode, trustProxy and
the rate-limit store. Exit code 1 when something needs fixing.

  --status <file>   status file of the running app. Default: the one a
                    development server writes for this folder, or
                    PENGESA_STATUS_FILE (set it on the server in production)
`;

function frameworkLines(project: Project): Line[] {
  const found = versionLines(project);
  if (found.length) return found;
  const version = project.frameworkVersion ? ` ${project.frameworkVersion}` : '';
  return [
    {
      level: 'ok',
      text: `${project.framework}${version}: no advisory pengesa has a rule for applies.`,
    },
  ];
}

/** `pengesa doctor`. Exit code 1 when a line is a warning. */
export function doctor(argv: readonly string[], io: Io, cwd: string): number {
  const { values } = parseArgs({
    args: [...argv],
    options: { status: { type: 'string' }, help: { type: 'boolean' } },
  });
  if (values.help) {
    io.out(DOCTOR_HELP);
    return 0;
  }
  const project = detectProject(cwd);
  if (!project) {
    io.err(`No package.json in ${cwd}, or it cannot be read. Run doctor at the root of the app.\n`);
    return 1;
  }
  const sections: Section[] = [
    ['Versions', frameworkLines(project)],
    ...runtimeSections(readStatus(cwd, values.status), project),
  ];
  io.out(sections.map(([title, lines]) => section(title, lines)).join('\n'));
  return sections.some(([, lines]) => lines.some((line) => line.level === 'warn')) ? 1 : 0;
}
