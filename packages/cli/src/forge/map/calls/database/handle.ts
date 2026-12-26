import type { App, Module } from '../../modules/load.ts';
import { chainsIn, firstIn } from '../../modules/within.ts';
import { type Place, placeOf } from '../../reach/follow.ts';
import type { Chain } from '../../read/chains.ts';
import { expressionEnd, type Span } from '../../read/expression.ts';
import { QUERY_METHODS } from '../tables.ts';
import { databasePackage, declaresDatabase, type Family } from './declared.ts';

const MAX_DEPTH = 5;
/**
 * What was found, and how deep the question came from: `undefined` past five
 * wrappers is no answer for who asks from nearer.
 */
const known = new WeakMap<Span, { family?: Family; depth: number }>();

/** True when the chain sends a query: what comes out is rows, not a handle. */
function queries({ root, steps }: Chain): boolean {
  return [root, ...steps].some(({ name, call }) => call !== undefined && QUERY_METHODS.has(name));
}

/**
 * The code of `decl` to look for a handle in: its `return` values first,
 * then all of it, for `store.db ??= open(); return store.db`.
 */
function placesIn(module: Module, { from, to }: Span): Span[][] {
  const { toks } = module.source;
  const given: Span[] = [];
  for (let i = from; i < to; i++) {
    if (toks[i]?.v !== 'return') continue;
    const value = { from: i + 1, to: expressionEnd(module.source, i + 1) };
    given.push(value);
    // A `return` inside this one is part of it already.
    i = value.to;
  }
  const whole = { from, to };
  const asks = given.length > 0 && chainsIn(module, whole).some(queries);
  return asks ? [given] : [given, [whole]];
}

/** The database behind the first names of `spans`, up to a query. */
function familyIn(app: App, module: Module, spans: Span[], depth: number): Family | undefined {
  for (const chain of spans.flatMap((span) => chainsIn(module, span))) {
    if (queries(chain)) return undefined;
    const place = placeOf(app, module, chain);
    // `db.collection('users')`, on a `db` that came as a parameter.
    const isCollection = !place && chain.steps.some(({ name }) => name === 'collection');
    if (isCollection && declaresDatabase(app, 'mongo')) return 'mongo';
    const family = databaseOf(app, place, depth + 1);
    if (family) return family;
  }
  return undefined;
}

/**
 * The kind of database the code at `decl` holds a connection to, through the clients,
 * wrappers and `getDb()` functions it is made of. Undefined for the rest,
 * and for the result of a query.
 */
function handleOf(app: App, module: Module, decl: Span, depth: number): Family | undefined {
  const cached = known.get(decl);
  if (cached && (cached.family || cached.depth <= depth)) return cached.family;
  if (depth > MAX_DEPTH) return undefined;
  // A handle that is made from itself (`globalThis.db ?? db`) must not turn in circles.
  known.set(decl, { depth });
  const found = placesIn(module, decl)
    .map((spans) => familyIn(app, module, spans, depth))
    .find((family) => family !== undefined);
  known.set(decl, { depth, ...(found && { family: found }) });
  return found;
}

/** The kind of database a place is a handle of, if it is one. */
export function databaseOf(app: App, place: Place | undefined, depth = 0): Family | undefined {
  if (!place) return undefined;
  if ('package' in place) return databasePackage(place.package);
  const { module, decl, span, value, rest } = place;
  // `this.db = createPool()`: a field holds what the call gives.
  const made = value ? firstIn(module, { from: value.from, to: value.from + 1 }) : undefined;
  if (value && made && made.to >= value.to && depth <= MAX_DEPTH)
    return familyIn(app, module, [value], depth);
  // `Database.getInstance().query(…)`: the method gives the handle.
  const isMethod = span !== decl && value?.from === span.from;
  if (isMethod && rest.length) return handleOf(app, module, span, depth);
  // A class or a method that queries is the app's own code: it is followed, not named.
  if (decl.kind === 'class' || span !== decl) return undefined;
  return handleOf(app, module, decl, depth);
}
