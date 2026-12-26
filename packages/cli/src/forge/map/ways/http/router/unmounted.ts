import type { App, Module } from '../../../modules/load.ts';
import { firstIn } from '../../../modules/within.ts';

/** True for the key `parameterKey` gives. */
const isParameter = (key: string): boolean => /:p\d+:\d+$/.test(key);

/** True for a router that answers nothing by itself: `Router()`, or the parameter of a plugin. */
function needsMount(app: App, key: string): boolean {
  if (isParameter(key)) return true;
  const colon = key.lastIndexOf(':');
  const module = app.modules.get(key.slice(0, colon));
  const at = Number(key.slice(colon + 1));
  const made = module ? firstIn(module, { from: at, to: at }) : undefined;
  return made !== undefined && [made.root, ...made.steps].some(({ name }) => /router$/i.test(name));
}

interface Tree {
  routes: ReadonlyArray<{ router: string; from: Module; line: number }>;
  mounts: ReadonlyArray<{ child: string }>;
  unread: ReadonlyArray<{ router: string; place: string }>;
}

/** What `tree` holds and a list of ways in cannot say. */
export function untold(
  app: App,
  { routes, mounts, unread }: Tree,
): { unread: string[]; unmounted: string[] } {
  const mounted = new Set(mounts.map(({ child }) => child));
  const known = new Set([...mounted, ...routes.map(({ router }) => router)]);
  const alone = new Map<string, string>();
  for (const { router, from, line } of routes)
    if (!mounted.has(router) && !alone.has(router) && needsMount(app, router))
      alone.set(router, `${from.source.path}:${line}`);
  // Any parameter could be a router: one is when it is used as one elsewhere.
  const isRouter = (key: string) => !isParameter(key) || known.has(key);
  return {
    unread: unread.flatMap(({ router, place }) => (isRouter(router) ? [place] : [])),
    unmounted: [...alone.values()],
  };
}
