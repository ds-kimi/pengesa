import { blockedError, detectPathTraversal, SINK_RULES } from '@pengesa/core';
import { currentContext, type RequestContext } from '../../context/context.ts';
import { markSeen } from '../../runtime/hooks.ts';
import { getRuntime } from '../../runtime/runtime.ts';
import { reportSinkMatch } from '../report.ts';
import { pathValuesOf } from './precheck.ts';

const HOOK = 'fs';

/** Paths remembered per request; past that, a path may be checked again. */
const MAX_REMEMBERED = 512;

/**
 * A path argument as text; undefined for a file descriptor. `fs` takes a
 * path as bytes in any typed array, not only in a `Buffer`.
 */
function textOf(path: unknown): string | undefined {
  if (typeof path === 'string') return path;
  if (path instanceof URL) return path.href;
  if (!ArrayBuffer.isView(path)) return undefined;
  return Buffer.from(path.buffer, path.byteOffset, path.byteLength).toString('utf8');
}

function inspect(context: RequestContext, path: string): Error | undefined {
  const values = pathValuesOf(context);
  if (!values.length) return undefined;
  context.pathsChecked ??= new Map();
  const checked = context.pathsChecked;
  if (checked.has(path)) return checked.get(path);
  if (checked.size < MAX_REMEMBERED) checked.set(path, undefined);
  const runtime = getRuntime();
  const match = runtime && detectPathTraversal(path, values);
  if (!runtime || !match) return undefined;
  const { candidate } = match;
  const finding = reportSinkMatch(runtime, context, SINK_RULES.path, {
    reason: `path traversal: ${match.reason} (${HOOK})`,
    source: candidate.source,
    key: candidate.key,
    value: candidate.original,
  });
  const blocked = finding && blockedError(finding.ruleId, finding.reason);
  if (blocked && checked.has(path)) checked.set(path, blocked);
  return blocked;
}

/**
 * Checks the first `count` arguments of an `fs` call as paths. Returns the
 * error to raise instead of touching the file, else undefined. Outside a
 * request, and for a request with no value that could move a path, it does
 * nothing; an internal failure lets the call through.
 */
export function checkPaths(args: unknown[], count: number): Error | undefined {
  markSeen(HOOK);
  const context = currentContext();
  if (!context) return undefined;
  try {
    for (let i = 0; i < count; i++) {
      const path = textOf(args[i]);
      const blocked = path === undefined ? undefined : inspect(context, path);
      if (blocked) return blocked;
    }
  } catch (error) {
    getRuntime()?.onError(error);
  }
  return undefined;
}
