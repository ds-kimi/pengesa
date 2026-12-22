import { namesOf } from './blind.ts';
import type { App } from './modules/load.ts';
import { reachOf } from './reach/reach.ts';
import type { Known, Node } from './reach/signature.ts';
import { lineAt } from './ways/way.ts';

/** Middleware that does more than pass a request on. It may answer one, on a path the map cannot name. */
export function unlisted(app: App, middleware: readonly Node[], known: Known): string[] {
  const found = middleware
    .filter((node) => reachOf(app, [node], known).calls.length)
    .map((node) => `${node.module.source.path}:${lineAt(node.module, node.from)}`);
  if (!found.length) return [];
  return [
    `Middleware is not listed as a way in, and some of it may reach a dangerous call: ${namesOf([...new Set(found)])}.`,
  ];
}
