import { defineDetector } from '../../define.ts';
import type { Detector } from '../../types.ts';
import { type BuilderOptions, declared, fieldNames, refuse } from '../options.ts';
import { sentField } from './sent.ts';

export interface NeverFromClientOptions extends BuilderOptions {
  routes: readonly string[];
  /** Names the server decides, such as `price`, `role` or `isAdmin`. Case is ignored. */
  fields: readonly string[];
}

/**
 * A client never sends these fields: the server decides them. Looks in the
 * query and in a JSON or form body, at any depth. Leave out of `routes`
 * the ones where an administrator does send them.
 */
export function neverFromClient(options: NeverFromClientOptions): Detector<'request'> {
  const names = fieldNames(options.id, options.fields);
  if (!names.size) refuse(options.id, 'fields must hold at least one name');
  return defineDetector({
    ...declared(options, `The client decides ${[...names].join(', ')}`),
    on: 'request',
    check({ request }) {
      const found = sentField([request.query, request.body], names);
      return found && { reason: `the client sent "${found.name}"`, value: found.value };
    },
  });
}
