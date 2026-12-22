import type { ForgeMap, MapCall, WorkUnit } from '../types.ts';
import { plural } from './words.ts';

const list = (lines: readonly string[]) => lines.map((line) => `    ${line}\n`).join('');

function sizeOf({ id, ways, files, lines, tokens }: WorkUnit): string {
  const size = [
    plural(files.length, 'file'),
    plural(lines, 'line'),
    `about ${plural(tokens, 'token')}`,
  ];
  return `${id}: ${plural(ways.length, 'way')} in, ${size.join(', ')}`;
}

/** The units of work with the files every one of them shares, to hand out to agents. */
export function unitsText({ units, shared }: ForgeMap): string {
  if (!units.length) return '  No way in reaches anything: there is no unit of work\n';
  const total = units.reduce((sum, { tokens }) => sum + tokens, 0);
  return [
    `  ${plural(units.length, 'unit')} of work, about ${plural(total, 'token')} of code\n\n`,
    list(units.map(sizeOf)),
    ...(shared.length ? [`\n  Shared by many ways in: read these first\n\n${list(shared)}`] : []),
  ].join('');
}

function callLine({ call, file, line, built, via }: MapCall): string {
  const way = via.length ? `${via.join(' > ')} > ` : '';
  return `    ${way}${call}${built ? '  (text built from values)' : ''}  ${file}:${line}`;
}

/** One unit: its files, and each of its ways in with every call but those of the shared files. */
export function unitText({ units, ways, shared }: ForgeMap, id: string): string {
  const unit = units.find((one) => one.id === id);
  if (!unit)
    throw new Error(`no unit ${JSON.stringify(id)}. pengesa forge map --units lists them.`);
  const own = ways.filter((way) => unit.ways.includes(way.id) && unit.files.includes(way.file));
  const blocks = own.map(({ id: name, file, line, calls, checks }) => {
    const seen = checks.length
      ? `checks seen: ${checks.join(', ')}`
      : 'no check of the caller seen';
    const near = calls.filter((call) => !shared.includes(call.file)).map(callLine);
    return `${list([`${name}  ${file}:${line}`, `    ${seen}`, ...near])}\n`;
  });
  return `  ${sizeOf(unit)}\n\n${list(unit.files)}\n  Ways in, without the calls of the shared files\n\n${blocks.join('')}`;
}
