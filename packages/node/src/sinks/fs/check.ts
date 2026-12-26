import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blockedError, detectPathTraversal, onDrive, SINK_RULES } from '@pengesa/core';
import { candidatesOf } from '../../context/candidates.ts';
import { currentContext, type RequestContext } from '../../context/context.ts';
import { compare, isOver } from '../../context/past/compare.ts';
import { refuseCall } from '../../detectors/call.ts';
import { isQuiet } from '../../detectors/quiet.ts';
import { markSeen } from '../../runtime/hooks.ts';
import { getRuntime } from '../../runtime/runtime.ts';
import { refusedUser } from '../../user/deny.ts';
import { passedFor } from '../memory/passed.ts';
import { reportSinkMatch } from '../report.ts';
import { opOf } from './methods.ts';
import { movingPaths } from './precheck.ts';

const HOOK = 'fs';

/** Paths remembered per request; past that, a path may be checked again. */
const MAX_REMEMBERED = 512;

/** Windows finds `C:key` in the folder that is open on that drive. Elsewhere it is a name. */
const opened = (path: string) =>
  process.platform === 'win32' && onDrive(path) ? resolve(path) : path;

/**
 * A path argument as text; undefined for a file descriptor. `fs` takes a
 * path as bytes in any typed array, not only in a `Buffer`.
 */
function textOf(path: unknown): string | undefined {
  if (typeof path === 'string') return opened(path);
  // `fs` takes any object of this shape for a URL, whichever realm made it.
  const { href, protocol } = (path ?? {}) as { href?: unknown; protocol?: unknown };
  if (typeof href === 'string' && protocol) return href;
  if (!ArrayBuffer.isView(path)) return undefined;
  return opened(Buffer.from(path.buffer, path.byteOffset, path.byteLength).toString('utf8'));
}

/** A path for which time ran out is not remembered as passed: the next call may have some. */
function inspect(context: RequestContext, path: string): Error | undefined {
  const values = movingPaths(context, candidatesOf(context));
  if (!values.length && !isOver(context)) return undefined;
  context.pathsChecked ??= new Map();
  const checked = context.pathsChecked;
  if (checked.has(path)) return checked.get(path);
  context.pathsPassed = passedFor(context.pathsPassed, values);
  const passed = context.pathsPassed.keys;
  if (passed.has(path)) return undefined;
  const runtime = getRuntime();
  const { found: match, looked } = runtime
    ? compare(context, { text: path, how: 'names' }, (candidates) =>
        detectPathTraversal(path, movingPaths(context, candidates)),
      )
    : {};
  if (!runtime || !match) {
    if (looked === 'all' && passed.size < MAX_REMEMBERED) passed.add(path);
    return undefined;
  }
  const { candidate } = match;
  const finding = reportSinkMatch(runtime, context, SINK_RULES.path, {
    reason: `path traversal: ${match.reason} (${HOOK})`,
    source: candidate.source,
    key: candidate.key,
    value: candidate.original,
  });
  const blocked = finding && blockedError(finding.ruleId, finding.reason);
  if (checked.size < MAX_REMEMBERED) checked.set(path, blocked);
  return blocked;
}

/**
 * Runs the application's `file` detectors on one path. Only an object is a URL
 * to `fs`: the text `file:/../key` is a folder named `file:`, which Windows
 * takes away with the `..` and then reads `key`.
 */
function detectFile(
  context: RequestContext | undefined,
  given: unknown,
  text: string,
  op: 'read' | 'write',
): Error | undefined {
  if (!getRuntime()?.detectors) return undefined;
  const isUrl = typeof given === 'object' && !ArrayBuffer.isView(given);
  const path = resolve(isUrl ? fileURLToPath(text) : text);
  return refuseCall(context, 'file', HOOK, () => ({ path, op }), `${op} ${path}`);
}

/**
 * Checks the first `count` arguments of the call `name` of `fs` as paths.
 * Returns the error to raise instead of touching the file, else undefined.
 * Outside a request, and for a request with no value that could move a
 * path, only the application's own detectors look at it; an internal
 * failure lets the call through.
 */
export function checkPaths(args: unknown[], count: number, name: string): Error | undefined {
  markSeen(HOOK);
  // Not the file of the events: a client could name it and stop the log.
  if (isQuiet()) return undefined;
  const context = currentContext();
  if (!context && !getRuntime()?.detectors) return undefined;
  const denied = context && refusedUser(context);
  if (denied) return denied;
  try {
    for (let i = 0; i < count; i++) {
      const path = textOf(args[i]);
      if (path === undefined) continue;
      const blocked =
        (context && inspect(context, path)) ??
        detectFile(context, args[i], path, opOf(name, args, i));
      if (blocked) return blocked;
    }
  } catch (error) {
    getRuntime()?.onError(error);
  }
  return undefined;
}
