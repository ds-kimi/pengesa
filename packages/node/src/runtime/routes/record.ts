import { type NormalizedRequest, normalizeRequest } from '@pengesa/core';
import type { RequestContext } from '../../context/context.ts';
import { state } from '../runtime.ts';
import { addCalls } from './inventory.ts';
import { jsonKeys, routePath } from './shape.ts';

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

const ROUTES = 'node.routes';

function routes(): Map<string, RouteRecord> {
  const slots = state().slots;
  let map = slots.get(ROUTES) as Map<string, RouteRecord> | undefined;
  if (!map) {
    map = new Map();
    slots.set(ROUTES, map);
  }
  return map;
}

function addAll(list: string[], names: Iterable<string>): void {
  for (const name of names) {
    if (list.length >= MAX_KEYS) return;
    if (!list.includes(name)) list.push(name);
  }
}

/**
 * The record of the route `request` belongs to. A route not seen before is
 * dropped once `MAX_ROUTES` are kept: the inventory is for the app's own
 * routes, and a scanner must not grow it without end.
 */
function routeOf(request: NormalizedRequest): RouteRecord | undefined {
  const path = routePath(request.path);
  const key = `${request.method} ${path}`;
  const map = routes();
  let route = map.get(key);
  if (!route && map.size < MAX_ROUTES) {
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
  const text = body.bytes && !body.truncated ? Buffer.concat(body.chunks).toString('utf8') : '';
  const request = normalizeRequest({ ...head, body: undefined });
  const route = routeOf(request);
  if (!route) return;
  route.hits++;
  const group = `${Math.floor(status / 100)}xx`;
  route.statuses[group] = (route.statuses[group] ?? 0) + 1;
  addAll(route.sinks, context.reached ?? []);
  addCalls(route, context);
  addAll(
    route.params,
    request.query.map(([name]) => name),
  );
  const json = /json/i.test(request.contentType);
  for (const [path, type] of json && text ? jsonKeys(text, MAX_KEYS) : []) {
    if (Object.keys(route.body).length >= MAX_KEYS && !(path in route.body)) break;
    route.body[path] = type;
  }
}

/** Every route seen so far, a copy safe to serialise. */
export function routeList(): RouteRecord[] {
  return [...routes().values()].map((route) => structuredClone(route));
}
