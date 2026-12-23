import { readFileSync, statSync } from 'node:fs';
import { SourceMap, type SourceMapPayload } from 'node:module';
import { dirname, resolve } from 'node:path';
import type { Frame } from './stack.ts';

interface Section {
  offset: { line: number; column: number };
  map: SourceMapPayload;
}
type Payload = SourceMapPayload & { sections?: Section[] };

/** Maps read for one event: they are large, and let go with it. */
export type Maps = Map<string, Payload | undefined>;

/** A place in the source, and the text of that source when the map holds it. */
export interface Source extends Frame {
  content?: string | undefined;
}

/** Larger maps are left alone, for a request waits meanwhile: some 100 ms at these sizes. */
const MAX_MAP = 16 * 1024 * 1024;
/** The same for a map that is not in sections, all of which has to be decoded. */
const MAX_WHOLE = 6 * 1024 * 1024;

function mapOf(file: string, maps: Maps): Payload | undefined {
  const path = `${file}.map`;
  if (maps.has(path)) return maps.get(path);
  const size = statSync(path, { throwIfNoEntry: false })?.size ?? 0;
  const fits = size > 0 && size <= MAX_MAP;
  const read = fits ? (JSON.parse(readFileSync(path, 'utf8')) as Payload) : undefined;
  const map = read?.sections || size <= MAX_WHOLE ? read : undefined;
  maps.set(path, map);
  return map;
}

/** Turbopack writes a map per module. Only the one asked for is decoded: a whole chunk takes long. */
function sectionAt(map: Payload, line: number, column: number): Section {
  const isBefore = ({ offset }: Section) =>
    offset.line < line || (offset.line === line && offset.column <= column);
  const whole = { offset: { line: 0, column: 0 }, map };
  return map.sections ? (map.sections.findLast(isBefore) ?? whole) : whole;
}

/** Where the source is on this disk. Webpack names it from the root of the app. */
function pathOf(source: string, map: string, root: string | null | undefined): string {
  const sourceRoot = root ?? '';
  const [, inApp] = /^webpack:\/\/[^/]*\/([^?]+)/.exec(source) ?? [];
  if (inApp) return resolve(process.cwd(), inApp);
  // The address of a repository, say: no file of this disk.
  if ([source, sourceRoot].some((text) => /^[a-z-]{2,}:/i.test(text))) return source;
  return resolve(
    dirname(map),
    sourceRoot,
    source.includes('%') ? decodeURIComponent(source) : source,
  );
}

/**
 * The place in the source of a place in a built file, by the map beside it.
 * `none` without a map; `undefined` when the map does not know this place.
 */
export function sourceOf(frame: Frame, maps: Maps): Source | 'none' | undefined {
  const map = mapOf(frame.file, maps);
  if (!map) return 'none';
  const [line, column] = [frame.line - 1, frame.column - 1];
  const { offset, map: part } = sectionAt(map, line, column);
  const inPart = line - offset.line;
  const found = new SourceMap(part).findEntry(
    inPart,
    inPart === 0 ? column - offset.column : column,
  );
  // The nearest entry before it can be one of another line, which says nothing about this one.
  if (!('originalSource' in found) || found.generatedLine !== inPart) return undefined;
  const { originalSource: name, originalLine, originalColumn } = found;
  if (!name) return undefined;
  return {
    file: pathOf(name, frame.file, part.sourceRoot),
    line: originalLine + 1,
    column: originalColumn + 1,
    content: part.sourcesContent?.[part.sources.indexOf(name)] ?? undefined,
  };
}
