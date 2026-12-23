import type { Proof } from '../../check/proof.ts';
import type { CallKind } from '../../map/calls/tables.ts';
import { byInterest, CALLS, plural, told } from '../../map/output/words.ts';
import type { ForgeMap, MapWay } from '../../map/types.ts';
import { type Covered, STATES, type State } from './coverage.ts';
import { type Row, rows } from './rows.ts';

/** What the report says. Both forms are written from this and nothing else. */
export interface Facts {
  name: string;
  date: string;
  frameworks: string[];
  size: string;
  ways: number;
  /** Ways in that may reach a dangerous call. */
  reaching: number;
  states: Array<{ state: State; label: string; count: number }>;
  columns: string[];
  /** For each kind of way in: how many there are, and how many may reach each column. */
  kinds: Array<{ label: string; total: number; cells: number[] }>;
  detectors: Row[];
  requests: number;
  /** What the map does not see. */
  unseen: string[];
  /** The ways in nobody answers for. Only in detail. */
  open?: Array<{ id: string; reaches: string; at: string }>;
}

const KINDS: ReadonlyArray<[MapWay['kind'], string]> = [
  ['route', 'Routes'],
  ['action', 'Server actions'],
  ['page', 'Pages'],
  ['job', 'Jobs'],
  ['tool', 'Tools'],
];

function table({ ways }: ForgeMap): Pick<Facts, 'columns' | 'kinds'> {
  const may = (way: MapWay, kind: CallKind) => way.calls.some((call) => call.kind === kind);
  const used = (Object.keys(CALLS) as CallKind[]).filter((kind) =>
    ways.some((way) => may(way, kind)),
  );
  const kinds = KINDS.flatMap(([kind, label]) => {
    const own = ways.filter((way) => way.kind === kind);
    if (!own.length) return [];
    const cells = used.map((call) => own.filter((way) => may(way, call)).length);
    return [{ label, total: own.length, cells }];
  });
  return {
    columns: used.map((kind) => CALLS[kind].replace(/^./, (first) => first.toUpperCase())),
    kinds,
  };
}

export interface Found {
  map: ForgeMap;
  /** What the map does not see, without a name in it. */
  unnamed: string[];
  covered: Covered[];
  proof: Proof;
}

/**
 * Puts the report together. Without `detailed` it holds counts and the names
 * of the detectors only: which routes nobody watches is a map for an
 * attacker, so a page made to be posted does not say it. Reasons of a failed
 * proof are never in it: they can quote a case, or a path of the machine.
 */
export function factsOf(
  { map, unnamed, covered, proof }: Found,
  name: string,
  detailed: boolean,
): Facts {
  const of = (state: State) => covered.filter((one) => one.state === state);
  const states = (Object.keys(STATES) as State[]).map((state) => ({
    ...{ state, label: STATES[state], count: of(state).length },
  }));
  const open = of('open').map(({ way }) => way);
  return {
    name,
    date: new Date().toISOString().slice(0, 10),
    frameworks: map.app.frameworks,
    size: `${plural(map.read.files, 'file')}, ${plural(map.read.lines, 'line')}`,
    ways: map.ways.length,
    reaching: covered.length,
    states: states.filter(({ count }) => count),
    ...table(map),
    detectors: rows(proof, detailed),
    requests: proof.requests,
    unseen: detailed ? map.blind : unnamed,
    ...(detailed && {
      open: byInterest(open).map((way) => ({
        ...{ id: way.id, reaches: told(way), at: `${way.file}:${way.line}` },
      })),
    }),
  };
}
