import { isReached, type Limit } from '../../../request/body/types.ts';
import { addPlace, type Take, type Tree } from './tree.ts';

/** A name some parser cuts, or whose value may be a document of its own. */
const SPECIAL = /[.[\]]|^(?:query|operations)$/;
/** A field with longer JSON is looked into by `bodyValues`. */
const LONG_FIELD = 8_192;

/**
 * The names and values of a form that every parser reads the same way, which
 * are nearly all of them. The other pairs are given back, as a form that
 * `bodyValues` reads.
 */
export function eachPair(body: string, tree: Tree, take: Take, limit: Limit): string {
  const rest: string[] = [];
  for (const pair of body.split('&')) {
    if (isReached(limit, tree.up.length)) break;
    const at = pair.indexOf('=');
    const name = at < 0 ? pair : pair.slice(0, at);
    if (/[%+\]]/.test(pair) || SPECIAL.test(name) || pair.length > LONG_FIELD) {
      rest.push(pair);
      continue;
    }
    const place = addPlace(tree, name, 0);
    take(name, place, true);
    if (at >= 0) take(pair.slice(at + 1), place, false);
  }
  return rest.join('&');
}
