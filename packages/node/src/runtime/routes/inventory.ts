import { queryShape, type SqlCheckOptions } from '@pengesa/core';
import type { RequestContext } from '../../context/context.ts';
import { steeredBy } from '../../sinks/outbound/steered.ts';
import { state } from '../runtime.ts';
import { holdsValue, partSent } from './names/sent.ts';
import { namesIn, textsOf } from './names/texts.ts';
import type { RouteRecord } from './record.ts';

/** Bounds: shapes and hosts per route, and the length of one query and one shape. */
export const MAX_SHAPES = 50;
export const MAX_HOSTS = 50;
const MAX_QUERY_LENGTH = 100_000;
const MAX_SHAPE_LENGTH = 4_000;
/** Characters of all shapes together: the status file is written again and again. */
export const MAX_SHAPE_TOTAL = 1_000_000;

/** Stands for every host the client named: the name itself is a request value. */
export const CHOSEN_HOST = '(chosen by the request)';

const TOTAL = 'node.routes.shapes';

/** Adds the shape of `sql`; false when the inventory does not hold it. */
function addShape(
  route: RouteRecord,
  sql: string,
  options: SqlCheckOptions,
  sent: ReadonlySet<string>,
): boolean {
  const { dialect, ...rest } = options;
  const shape = sql.length > MAX_QUERY_LENGTH ? undefined : queryShape(sql, dialect, rest);
  if (shape === undefined || shape.length > MAX_SHAPE_LENGTH) return false;
  if (route.shapes?.includes(shape)) return true;
  if (holdsValue(shape, sent)) return false;
  route.shapes ??= [];
  const slots = state().slots;
  const total = ((slots.get(TOTAL) as number | undefined) ?? 0) + shape.length;
  if (route.shapes.length >= MAX_SHAPES || total > MAX_SHAPE_TOTAL) return false;
  slots.set(TOTAL, total);
  route.shapes.push(shape);
  return true;
}

function addHost(route: RouteRecord, name: string): void {
  route.hosts ??= [];
  if (route.hosts.length < MAX_HOSTS && !route.hosts.includes(name)) route.hosts.push(name);
}

/**
 * Adds what a finished request queried and connected to. Done here and not
 * at each call, when the whole request is known: a host is only written
 * down once nothing the client sent names it.
 */
export function addCalls(route: RouteRecord, context: RequestContext): void {
  const { calls } = context;
  if (!calls) return;
  const sent = textsOf(context);
  const names = calls.queries.size ? namesIn(sent) : sent;
  let complete = !calls.full;
  for (const [sql, options] of calls.queries) {
    if (options && !addShape(route, sql, options, names)) complete = false;
  }
  if (!complete) route.moreShapes = true;
  for (const [name, { host, port }] of calls.hosts) {
    addHost(route, steeredBy(context, host, port) || partSent(host, sent) ? CHOSEN_HOST : name);
  }
}
