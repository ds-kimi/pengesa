import type { Module } from '../../../modules/load.ts';
import type { Node } from '../../../reach/signature.ts';
import type { Guard, Mount } from '../mounts.ts';
import type { OwnRoute } from '../routes/routes.ts';

/** A route on the router that holds it. */
export interface Placed extends OwnRoute {
  /** The file that adds it, which may not hold its code. */
  from: Module;
  router: string;
  at: number;
  given?: number;
}

/** Everything the app puts on its routers. */
export interface Tree {
  routes: Placed[];
  mounts: Mount[];
  guards: Guard[];
  /** Hono's `basePath('/api')` and Koa's `prefix`, by router. */
  bases: Map<string, string>;
  middleware: Node[];
  /** Where a route is added that no text spells out. */
  unread: Array<{ router: string; place: string }>;
}
