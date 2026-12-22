import { checkPathPattern, compilePathPattern } from '../../../request/paths.ts';
import { defineDetector } from '../../define.ts';
import type { Detector } from '../../types.ts';
import { type BuilderOptions, declared, fieldNames, refuse, textsOf } from '../options.ts';
import { sentField } from './sent.ts';

export interface TrapOptions extends Omit<BuilderOptions, 'routes'> {
  /** Paths that look like yours and that no route serves; patterns as in the config. */
  paths?: readonly string[];
  /** Names of fields and cookies that nothing in the application reads or sets. */
  fields?: readonly string[];
}

/**
 * Names that look like this application's own and exist nowhere in it. No
 * page links to them, so whoever uses one is guessing. A path is reported
 * and never blocked: the answer stays the application's own 404, which
 * does not tell the client it was seen. A field can be blocked.
 */
export function trap(options: TrapOptions): Detector<'request'> {
  const { id } = options;
  const paths = textsOf(id, 'paths', options.paths ?? []);
  const names = fieldNames(id, options.fields ?? []);
  if (!paths.length && !names.size) refuse(id, 'paths or fields must hold at least one name');
  for (const path of paths) {
    const problem = checkPathPattern(path);
    if (problem) refuse(id, `path "${path}": ${problem}`);
  }
  const matches = paths.map(compilePathPattern);
  return defineDetector({
    ...declared(options, 'Somebody tries names that exist nowhere in the application'),
    on: 'request',
    check({ request }) {
      if (matches.some((match) => match(request.path)))
        return { reason: 'a path that exists nowhere', value: request.path, unsure: true };
      const found = sentField([request.query, request.body, request.cookies], names);
      return found && { reason: `the field "${found.name}" exists nowhere`, value: found.value };
    },
  });
}
