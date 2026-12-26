import { type NormalizedRequest, normalizeRequest } from '@pengesa/core';
import type { RequestContext } from '../../context/context.ts';
import { addCalls } from './inventory.ts';
import { fieldName, routePath } from './names/name.ts';
import { makeRoom, routes } from './names/store.ts';
import { jsonKeys } from './shape.ts';

/** Bounds: routes kept, and names or key paths kept per route. */
export const MAX_ROUTES = 500;
export const MAX_KEYS = 50;

/** What the app's traffic showed about one route. Names and types only, never values. */
export interface RouteRecord {
  method: string;
  path: string;
  hits: number;
  /** Count per status class: `2xx`, `4xx`, … */
  statuses: Record<string, number>;
  /** Hooks of the dangerous calls the route made (`pg`, `child_process`, …). */
  sinks: string[];
  /** Query parameter names. */
  params: string[];
  /** JSON body key paths with their JSON type. */
  body: Record<string, string>;
  /** Shapes of the SQL queries the route ran (see `queryShape`). Absent when none was seen. */
  shapes?: string[];
  /** True when a query of this route is not in `shapes`: too many, too long, or unreadable. */
  moreShapes?: boolean;
  /** Hosts the route connected to, as `host:port`. */
  hosts?: string[];
}

function addAll(list: string[], names: Iterable<string>): void {
  for (const name of names) {
    if (list.length >= MAX_KEYS) return;
    if (!list.includes(name)) list.push(name);
  }
}

/**
 * The record of the route `request` belongs to. Once `MAX_ROUTES` are kept,
 * a new one takes the place of a path that was only guessed, or is dropped:
 * a scanner must not grow the inventory, nor keep the app's routes out.
 */
function routeOf(request: NormalizedRequest, failed: boolean): RouteRecord | undefined {
  const path = routePath(request.path);
  const key = `${request.method} ${path}`;
  const map = routes();
  let route = map.get(key);
  if (!route && (map.size < MAX_ROUTES || (!failed && makeRoom(map)))) {
    route = {
      method: request.method,
      path,
      hits: 0,
      statuses: {},
      sinks: [],
      params: [],
      body: {},
    };
    map.set(key, route);
  }
  return route;
}

/** Adds a finished request to its route. */
export function recordRoute(context: RequestContext, status: number): void {
  const { body, head } = context;
  const request = normalizeRequest({ ...head, body: undefined });
  const route = routeOf(request, status >= 400 && status < 500);
  if (!route) return;
  route.hits++;
  const group = `${Math.floor(status / 100)}xx`;
  route.statuses[group] = (route.statuses[group] ?? 0) + 1;
  addAll(route.sinks, context.reached ?? []);
  addCalls(route, context);
  addAll(
    route.params,
    request.query.map(([name]) => fieldName(name)),
  );
  // Asked first: an upload of a megabyte is not made a text for nothing.
  const isJson = body.bytes > 0 && !body.truncated && /json/i.test(request.contentType);
  const text = isJson ? Buffer.concat(body.chunks).toString('utf8') : '';
  for (const [path, type] of text ? jsonKeys(text, MAX_KEYS) : []) {
    if (Object.keys(route.body).length >= MAX_KEYS && !(path in route.body)) break;
    route.body[path] = type;
  }
}

/** Every route seen so far, a copy safe to serialise. */
export function routeList(): RouteRecord[] {
  return [...routes().values()].map((route) => structuredClone(route));
}
