import { getRuntime, state } from '../../runtime/runtime.ts';
import { isPlausible, nameInApp } from './file.ts';
import { type Maps, type Source, sourceOf } from './source.ts';
import { type Frame, frameOf, stackText } from './stack.ts';
import { isLibrary, isOwn, isPengesa } from './whose.ts';

/** The lines of the application that made a call, as `lib/search.ts:14`. */
export interface Caller {
  at: string;
  /** Who called that line, nearest first. */
  via?: string[];
}

/** A place told in the event, code to pass over, or code that cannot be named. */
type Known = { name: string } | { own: string } | 'library' | 'unknown';

const PLACES = 'node.sinks.places';
/** An app has far fewer lines that call something; past it, the oldest is read again. */
const MAX_PLACES = 1_000;
const MAX_VIA = 3;
/**
 * A query of `postgres`, Drizzle or Knex is sent when something awaits it,
 * which can be far from the line that wrote it.
 */
const STARTED_LATE = /^(?:async )?(?:\S+\.)?(?:then|catch|finally) \(/;

/** Written by a bundler: its lines are those of no file of the app. */
const isBuilt = ({ file, line, column }: Frame) =>
  /[\\/]\.[\w-]+[\\/]/.test(file) || line === 1 || column > 500;

function read(frame: Frame, own: string | undefined, maps: Maps): Known {
  if (own !== undefined && isLibrary(frame.file)) return 'library';
  const mapped = sourceOf(frame, maps);
  if (mapped === undefined) return 'unknown';
  const source: Source = mapped === 'none' ? frame : mapped;
  // Bundled with the app and without a map: which frames are its own cannot be told.
  if (own === undefined) return isPengesa(source.file) ? { own: source.file } : 'unknown';
  if (isLibrary(source.file) || isOwn(source.file, own)) return 'library';
  if (mapped === 'none' && isBuilt(frame)) return 'unknown';
  const name = nameInApp(source.file);
  return name && isPlausible(source) ? { name: `${name}:${source.line}` } : 'unknown';
}

/** `read`, and `unknown` for a file or a map that cannot be read: kept, so it is told once. */
function tryRead(frame: Frame, own: string | undefined, maps: Maps): Known {
  try {
    return read(frame, own, maps);
  } catch (error) {
    getRuntime()?.onError(error);
    return 'unknown';
  }
}

/** What is known of each place, kept: a map takes milliseconds to read. */
function known(text: string, own: string | undefined, maps: Maps): Known {
  const { slots } = state();
  const places = (slots.get(PLACES) as Map<string, Known> | undefined) ?? new Map();
  slots.set(PLACES, places);
  let place = places.get(text) as Known | undefined;
  if (!place) {
    const frame = frameOf(text);
    if (frame === 'builtin') return 'library';
    // Not kept: code made by `eval` has a new place each time, and would push out the others.
    if (!frame) return 'unknown';
    place = tryRead(frame, own, maps);
    if (places.size >= MAX_PLACES) places.delete(places.keys().next().value);
    places.set(text, place);
  }
  return place;
}

/**
 * The line of the application that makes the call being checked, and up to
 * three that led to it. Undefined when the nearest code that is not a
 * library cannot be named: the line after it would be the wrong one.
 */
export function callerOf(): Caller | undefined {
  const lines = stackText()?.split('\n    at ').slice(1) ?? [];
  const maps: Maps = new Map();
  const names = new Set<string>();
  let own: string | undefined;
  for (const line of lines) {
    const place = known(`at ${line}`, own, maps);
    if (place === 'library' && !(own && STARTED_LATE.test(line) && !names.size)) continue;
    if (typeof place === 'string' || names.size > MAX_VIA) break;
    if ('own' in place) own = place.own;
    else names.add(place.name);
  }
  const [at, ...via] = names;
  return at === undefined ? undefined : { at, ...(via.length ? { via } : {}) };
}
