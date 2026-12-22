import { namesOf, type Spot } from './blind.ts';
import type { App } from './modules/load.ts';
import { plural } from './output/words.ts';
import { reachOf } from './reach/reach.ts';
import type { Known, Node } from './reach/signature.ts';
import type { MapWay } from './types.ts';
import { lineAt } from './ways/way.ts';

/** Middleware that does more than pass a request on. It may answer one, on a path the map cannot name. */
export function unlisted(app: App, middleware: readonly Node[], known: Known): Spot[] {
  const found = middleware
    .filter((node) => reachOf(app, [node], known).calls.length)
    .map((node) => `${node.module.source.path}:${lineAt(node.module, node.from)}`);
  if (!found.length) return [];
  const line = 'Middleware is not listed as a way in, and some of it may reach a dangerous call';
  return [{ line: `${line}: ${namesOf([...new Set(found)])}.`, unnamed: `${line}.` }];
}

/** The routes a package answers. */
export function handedOver(ways: readonly MapWay[]): Spot[] {
  const handed = new Map<string, number>();
  for (const { answeredBy } of ways)
    if (answeredBy) handed.set(answeredBy, (handed.get(answeredBy) ?? 0) + 1);
  return [...handed].map(([name, count]) => {
    const start = `${plural(count, 'way')} in answered by`;
    return {
      line: `${start} ${name}, whose code is not read.`,
      unnamed: `${start} a package, whose code is not read.`,
    };
  });
}
