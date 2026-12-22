import type { App, Module } from '../../modules/load.ts';
import type { Place } from '../../reach/follow.ts';
import type { Chain, Step } from '../../read/chains.ts';
import { QUERY_METHODS, TELLING_METHODS } from '../tables.ts';
import { takesSql } from '../text.ts';
import { declaresDatabase, type Family, usesPackage } from './declared.ts';
import { databaseOf } from './handle.ts';

export interface Query {
  kind: Family;
  /** The step that sends it. */
  step: Step;
}

const isCalled = ({ call }: Step) => call !== undefined;

/** A query on something known to be a database handle. */
function onHandle(
  module: Module,
  chain: Chain,
  kind: Family,
  place: Place | undefined,
): Query | undefined {
  const inApp = place !== undefined && !('package' in place);
  const taken = place && 'package' in place && !chain.steps.length ? place.rest.at(-1) : undefined;
  const { root, steps, made } = chain;
  if (inApp && !steps.length && !made && root.call !== undefined) {
    // `sql\`…\`` and `query('SELECT …')`, where the handle itself is called.
    const isTag = module.source.toks[root.call]?.v === '`';
    if (isTag || takesSql(module.source, root)) return { kind, step: root };
  }
  const step = steps.find((each) => isCalled(each) && QUERY_METHODS.has(each.name));
  // `const { query } = db; query(…)`.
  const isTaken = !step && !inApp && !made && isCalled(root) && QUERY_METHODS.has(taken ?? '');
  return isTaken ? { kind, step: root } : step && { kind, step };
}

// What a transaction or a client is called when it comes as a parameter.
const CLIENT = /^(?:tx|trx|transaction|prisma|db|payload)$/;

/** True for the result of a query, kept in a `const`: a document of Mongoose has methods too. */
function isLocalValue(place: Place | undefined): boolean {
  if (!place || 'package' in place) return false;
  return place.decl.kind === 'value' && place.span === place.decl && place.rest.length > 0;
}

/** A query on something unknown, given away by the name of its client or its method. */
function byName(app: App, place: Place | undefined, { root, steps }: Chain): Query | undefined {
  if (place && !isLocalValue(place)) return undefined;
  const family = (['sql', 'mongo'] as const).find((each) => declaresDatabase(app, each));
  const called = steps.filter(isCalled);
  const isClient = [root, ...steps.slice(0, -1)].some(
    ({ name }) => CLIENT.test(name) && (name !== 'payload' || usesPackage(app, 'payload')),
  );
  const names = !place && isClient ? QUERY_METHODS : TELLING_METHODS;
  const step = called.find(({ name }) => names.has(name));
  // `req.session.save()` writes to the session store, whatever that is.
  const ofSession = step?.name === 'save' && steps.some(({ name }) => name === 'session');
  return family && step && !ofSession ? { kind: family, step } : undefined;
}

/** The query `chain` sends, if it sends one. `place` is where the chain leads. */
export function databaseQuery(
  app: App,
  module: Module,
  place: Place | undefined,
  chain: Chain,
): Query | undefined {
  const { root, steps } = chain;
  const family = databaseOf(app, place);
  const known = family && onHandle(module, chain, family, place);
  if (known) return known;
  const called = [root, ...steps].filter(isCalled);
  if (called.some(({ name }) => name === 'collection')) {
    const step = called.find(({ name }) => QUERY_METHODS.has(name));
    if (step) return { kind: 'mongo', step };
  }
  const withText = place ? undefined : called.find((step) => takesSql(module.source, step));
  return withText ? { kind: 'sql', step: withText } : byName(app, place, chain);
}
