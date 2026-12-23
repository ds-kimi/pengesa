import type { App, Module } from '../modules/load.ts';
import { printOf } from '../print/print.ts';
import type { Place } from '../reach/follow.ts';
import type { Chain, Step } from '../read/chains.ts';
import { databasePackage } from './database/declared.ts';
import { databaseQuery } from './database/query.ts';
import { type CallKind, GLOBALS, PACKAGES, SENDS_FILE } from './tables.ts';
import { isBuilt, lastOf } from './text.ts';

/** A dangerous call the app's code makes. */
export interface Dangerous {
  kind: CallKind;
  /** As written: `db.query`, `fs.readFile`. */
  call: string;
  file: string;
  line: number;
  /** Its text is put together from values (SQL and commands). */
  built?: true;
}

type Match = { kind: CallKind; step: Step };

/** `promisify(exec)`: the function is handed over, and called under another name. */
function isGiven({ source: { toks, parent } }: Module, { at, to }: Chain): boolean {
  const open = parent[at] as number;
  const before = toks[open - 1];
  const isArgument =
    toks[open]?.v === '(' && before?.k === 'w' && !/^(?:if|while|switch|return)$/.test(before.v);
  return isArgument && /^[(,]$/.test(toks[at - 1]?.v ?? '') && /^[),]$/.test(toks[to + 1]?.v ?? '');
}

function byPackage(module: Module, place: Place, chain: Chain): Match | undefined {
  if (!('package' in place)) return undefined;
  const steps = [chain.root, ...chain.steps].filter(({ call }) => call !== undefined);
  for (const [pattern, kind, names] of PACKAGES) {
    if (!pattern.test(place.package)) continue;
    // The name in the package, not the one the file gave it: `import { exec as run }`.
    const real = place.rest.at(0) ?? place.name;
    const step = names === true ? steps[0] : steps.find(({ name }) => names.has(name));
    if (step) return { kind, step };
    if (names !== true && names.has(real) && steps[0]) return { kind, step: steps[0] };
    const last = chain.steps.at(-1) ?? chain.root;
    const isNamed = names === true ? /^(?:exec|spawn|fork|run)/.test(real) : names.has(real);
    if (isNamed && !steps.length && isGiven(module, chain)) return { kind, step: last };
  }
  return undefined;
}

function byName(chain: Chain): Match | undefined {
  const { root, steps } = chain;
  const isGlobal = root.name === 'globalThis' ? steps[0] : root;
  if (isGlobal?.call !== undefined && Object.hasOwn(GLOBALS, isGlobal.name))
    return { kind: GLOBALS[isGlobal.name] as CallKind, step: isGlobal };
  const file = steps.find(({ name, call }) => call !== undefined && SENDS_FILE.has(name));
  return file && { kind: 'file', step: file };
}

/**
 * The dangerous call `chain` makes, if it makes one, with a digest of what
 * it is given. `place` is where the chain leads.
 */
export function dangerousCall(
  app: App,
  module: Module,
  chain: Chain,
  place: Place | undefined,
): { made: Dangerous; print: string } | undefined {
  // `new Pool()` and `new PrismaClient()` make a handle; only `new Function()` runs something.
  if (chain.made && chain.root.name !== 'Function') return undefined;
  const isDatabase = place && 'package' in place && databasePackage(place.package);
  const found =
    (place && !isDatabase ? byPackage(module, place, chain) : undefined) ??
    databaseQuery(app, module, place, chain) ??
    (place ? undefined : byName(chain));
  if (!found) return undefined;
  const { kind, step } = found;
  const names = [chain.root, ...chain.steps];
  const call = names.slice(0, names.indexOf(step) + 1).map(({ name }) => name);
  const { path: file } = module.source;
  const built = (kind === 'sql' || kind === 'shell') && isBuilt(module, step);
  const made = { kind, call: call.join('.'), file, line: step.line, ...(built && { built }) };
  const isQuery = kind === 'sql' || kind === 'mongo';
  const last = isQuery ? lastOf(names.slice(names.indexOf(step))) : step.call;
  return { made, print: `${kind} ${made.call} ${printOf(app, module, step, last)}` };
}
