import type { StatusSnapshot } from '@pengesa/node/internal';
import type { Line } from '../output.ts';
import { commandsOf } from '../project/commands.ts';
import type { Project } from '../project/detect.ts';
import { detectorLines, hookLines, outboundLines } from './hooks.ts';
import { programLines } from './settings/programs.ts';
import { settingLines } from './settings/settings.ts';
import { clientLines, unaskedLines, unnamedLines } from './setup/idle.ts';
import { notLoadedLines } from './setup/loaded.ts';
import { openBelowLines, unseenPathLines } from './setup/paths.ts';
import { allowLines, requestRuleLines, unwiredLines } from './setup/rules.ts';
import { bareStartLines, unreadSwitchLines } from './setup/started.ts';
import { protectionLines } from './setup/tenant/protection.ts';
import type { Status } from './status.ts';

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

export type Section = [title: string, lines: Line[]];

/** The settings of the running app, and what each of them does not do here. */
function appLines({ alive }: Status, snapshot: StatusSnapshot, project: Project): Line[] {
  return [
    ...(alive ? [] : [STOPPED]),
    ...settingLines(snapshot),
    ...unreadSwitchLines(project, snapshot, alive),
    ...bareStartLines(project, snapshot),
    ...allowLines(snapshot),
    ...requestRuleLines(snapshot, project),
    ...unaskedLines(snapshot, project),
    ...unnamedLines(snapshot),
    ...openBelowLines(snapshot),
    ...unseenPathLines(snapshot),
  ];
}

/** What the running app says of itself, or why there is none. */
export function runtimeSections(status: Status, project: Project): Section[] {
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
    [`Running app (pengesa ${snapshot.version}, ${age})`, appLines(status, snapshot, project)],
    ['Row-level security', protectionLines(snapshot)],
    ['Hooks', [...hookLines(snapshot, project), ...clientLines(project, snapshot)]],
    ['Outbound hosts', outboundLines(snapshot)],
    ['Programs', programLines(snapshot)],
    ['Detectors', [...detectorLines(snapshot), ...unwiredLines(snapshot, project)]],
  ];
  return sections.filter(([, lines]) => lines.length > 0);
}
