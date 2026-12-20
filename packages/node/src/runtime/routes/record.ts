import { normalizeRequest } from '@pengesa/core';
import { currentContext, type RequestContext } from '../../context/context.ts';
import { state } from '../runtime.ts';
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

/** Notes that the request being served reached the hook `name`. */
export function noteReached(name: string): void {
  const context = currentContext();
  if (!context || context.job !== undefined) return;
  if (!context.reached) context.reached = new Set();
  context.reached.add(name);
}

function addAll(list: string[], names: Iterable<string>): void {
  for (const name of names) {
    if (list.length >= MAX_KEYS) return;
    if (!list.includes(name)) list.push(name);
  }
}

/**
 * Adds a finished request to its route. A route not seen before is dropped
 * once `MAX_ROUTES` are kept: the inventory is for the app's own routes,
 * and a scanner must not grow it without end.
 */
export function recordRoute(context: RequestContext, status: number): void {
  const { body, head } = context;
  const text = body.bytes && !body.truncated ? Buffer.concat(body.chunks).toString('utf8') : '';
  const request = normalizeRequest({ ...head, body: undefined });
  const key = `${request.method} ${routePath(request.path)}`;
  const map = routes();
  let route = map.get(key);
  if (!route) {
    if (map.size >= MAX_ROUTES) return;
    const fresh = { hits: 0, statuses: {}, sinks: [], params: [], body: {} };
    route = { method: request.method, path: routePath(request.path), ...fresh };
    map.set(key, route);
  }
  route.hits++;
  const group = `${Math.floor(status / 100)}xx`;
  route.statuses[group] = (route.statuses[group] ?? 0) + 1;
  addAll(route.sinks, context.reached ?? []);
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
