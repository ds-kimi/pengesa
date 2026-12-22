import { state } from '../../runtime.ts';
import type { RouteRecord } from '../record.ts';

const ROUTES = 'node.routes';

/** The routes seen, the one seen first in front. */
export function routes(): Map<string, RouteRecord> {
  const slots = state().slots;
  let map = slots.get(ROUTES) as Map<string, RouteRecord> | undefined;
  if (!map) {
    map = new Map();
    slots.set(ROUTES, map);
  }
  return map;
}

/** True for a path that only ever answered 4xx and reached nothing: most likely no route. */
function isGuess({ statuses, sinks }: RouteRecord): boolean {
  return !sinks.length && Object.keys(statuses).every((group) => group === '4xx');
}

/** Makes room for one more route in a full inventory; false when each one is a route of the app. */
export function makeRoom(map: Map<string, RouteRecord>): boolean {
  for (const [key, route] of map) if (isGuess(route)) return map.delete(key);
  return false;
}
