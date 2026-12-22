import { normalizeRequest, type SinkCall, shellStartOf } from '@pengesa/core';
import type { Move } from './moves/moves.ts';

const CLIMB = /^(?:\.\.?[\\/])+/;

/**
 * The path as the code may have built it. A case often gives the file that
 * is opened in the end, `/etc/passwd`, where the application joined a
 * folder with `../../etc/passwd`: the built-in rule looks at the joined one.
 */
function pathsBuilt(path: string, move: Move): string[] {
  const sent = normalizeRequest(move.request).values.map(({ value }) => value);
  const climbing = sent.filter(
    (value) => CLIMB.test(value) && path.endsWith(value.replace(CLIMB, '')),
  );
  return [path, ...climbing.map((value) => `/srv/app/files/${value}`)];
}

/** What the built-in sink rules are shown for a move. A call with two values to check gives two. */
export function sinksOf(move: Move): SinkCall[] {
  const { made } = move;
  switch (made?.kind) {
    case 'sql':
      return [{ kind: 'sql', argument: made.call.text, dialect: made.call.dialect }];
    case 'mongo':
      return [made.call.filter, made.call.update]
        .filter((argument) => argument !== undefined)
        .map((argument) => ({ kind: 'nosql', argument }));
    case 'shell': {
      const { command, args, shell } = made.call;
      if (shell) return [{ kind: 'shell', argument: command }];
      const started = shellStartOf(command, args);
      if (!started) return [{ kind: 'argv', argument: args }];
      return [
        { kind: 'shell', argument: started.line },
        { kind: 'argv', argument: started.before },
      ];
    }
    case 'file':
      return pathsBuilt(made.call.path, move).map((argument) => ({ kind: 'path', argument }));
    case 'outbound':
      return [{ kind: 'outbound', argument: made.call }];
    default:
      return [];
  }
}
