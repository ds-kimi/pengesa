import { parseArgs } from 'node:util';
import { type Io, type Line, section } from '../output.ts';
import { commandsOf } from '../project/commands.ts';
import { detectProject, type Project } from '../project/detect.ts';
import { detectorLines, hookLines, outboundLines } from './hooks.ts';
import { settingLines } from './settings/settings.ts';
import { clientLines, unaskedLines, unnamedLines } from './setup/idle.ts';
import { notLoadedLines } from './setup/loaded.ts';
import { openBelowLines, unseenPathLines } from './setup/paths.ts';
import { allowLines, requestRuleLines, unwiredLines } from './setup/rules.ts';
import { bareStartLines, unreadSwitchLines } from './setup/started.ts';
import { readStatus, type Status } from './status.ts';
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

function noStatus(status: Status, exec: string): Line[] {
  return [
    {
      level: 'note',
      text: `No running app found (${status.file}).\nStart the app in development from this folder, use it, then run ${exec} doctor again. In production, set PENGESA_STATUS_FILE on the server and pass --status.`,
    },
  ];
}

const STOPPED: Line = {
  level: 'note',
  text: 'This is what the last run said. A server started for production writes nothing here unless PENGESA_STATUS_FILE is set on it.',
};

type Section = [title: string, lines: Line[]];

function runtimeSections(status: Status, project: Project): Section[] {
  const { snapshot } = status;
  if (!snapshot)
    return [
      [
        'Running app',
        [...notLoadedLines(project), ...noStatus(status, commandsOf(project.packageManager).exec)],
      ],
    ];
  const age = status.alive
    ? `pid ${snapshot.pid}, updated ${snapshot.updatedAt}`
    : `pid ${snapshot.pid} has stopped; last update ${snapshot.updatedAt}`;
  const sections: Section[] = [
    [
      `Running app (pengesa ${snapshot.version}, ${age})`,
      [
        ...(status.alive ? [] : [STOPPED]),
        ...settingLines(snapshot),
        ...unreadSwitchLines(project, snapshot, status.alive),
        ...bareStartLines(project, snapshot),
        ...allowLines(snapshot),
        ...requestRuleLines(snapshot, project),
        ...unaskedLines(snapshot, project),
        ...unnamedLines(snapshot),
        ...openBelowLines(snapshot),
        ...unseenPathLines(snapshot),
      ],
    ],
    ['Hooks', [...hookLines(snapshot, project), ...clientLines(project)]],
    ['Outbound hosts', outboundLines(snapshot)],
    ['Detectors', [...detectorLines(snapshot), ...unwiredLines(snapshot, project)]],
  ];
  return sections.filter(([, lines]) => lines.length > 0);
}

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
