import { accessChecks } from '../calls/auth.ts';
import { type Dangerous, dangerousCall } from '../calls/dangerous.ts';
import type { App, Module } from '../modules/load.ts';
import { chainsIn } from '../modules/within.ts';
import { printOf } from '../print/print.ts';
import type { Chain } from '../read/chains.ts';
import { type Place, placeOf } from './follow.ts';
import { once } from './inside/nearest.ts';
import {
  type Direct,
  type Known,
  keyOf,
  type Lead,
  type Node,
  type Step,
  signatureOf,
  viaOf,
} from './signature.ts';

/** What a way into the app may reach. */
export interface Reach {
  /** `via`: the functions on the way, outermost first. */
  calls: Array<Dangerous & { via: string[] }>;
  checks: string[];
  files: string[];
  /** The dangerous calls, and the calls on the way to them, with digests. See `printOf`. */
  signature: string[];
}

/** Code marked `use client` runs in the browser, whatever imports it. */
const runsHere = (module: Module) => module.directive !== 'use client';

/** The code at `place`, as `chain` leads there. */
function leadTo(
  app: App,
  module: Module,
  chain: Chain,
  { module: there, decl, span }: Exclude<Place, { package: string }>,
): Lead | undefined {
  // Naming a class makes or types an object; its methods are reached by their own calls.
  const code = decl.kind === 'class' && span === decl ? decl.members.get('constructor') : span;
  if (!code) return undefined;
  const steps = [chain.root, ...chain.steps];
  const name = steps.map((step) => step.name).join('.');
  const called = steps.find((step) => step.call !== undefined);
  const print = called && { print: `uses ${name} ${printOf(app, module, called)}` };
  return { module: there, name, from: code.from, to: code.to, ...print };
}

/** What one chain does and where it leads. */
interface Part {
  call?: { made: Dangerous; print: string } | undefined;
  checks: string[];
  lead?: Lead | undefined;
}

const parts = new WeakMap<Chain, Part>();

function partOf(app: App, module: Module, chain: Chain): Part {
  const place = placeOf(app, module, chain);
  const call = dangerousCall(app, module, chain, place);
  const checks = accessChecks(app, module, chain);
  // `const { find } = users` takes one method: `find` leads there, `users` to all of them.
  const isTaken = module.opened.has(chain.at) && !chain.steps.some((step) => step.call);
  const leads = !(isTaken && chain.root.call === undefined);
  const isOurs = place && !('package' in place) && runsHere(place.module);
  return { call, checks, lead: leads && isOurs ? leadTo(app, module, chain, place) : undefined };
}

/** Of a function in a function in a function, each chain is looked up once and not for all of them. */
function directOf(app: App, node: Node): Direct {
  const direct: Direct = { calls: [], prints: [], checks: [], leads: [] };
  for (const chain of chainsIn(node.module, node)) {
    const { call, checks, lead } = once(parts, chain, () => partOf(app, node.module, chain));
    if (call) {
      direct.calls.push(call.made);
      direct.prints.push(call.print);
    }
    direct.checks.push(...checks);
    if (lead) direct.leads.push(lead);
  }
  return direct;
}

/**
 * Everything the code in `starts` may reach, breadth first, so that `via`
 * is the shortest way there. It follows names, not values: a branch never
 * taken counts, which is why the map says "may".
 */
export function reachOf(app: App, starts: readonly Node[], known: Known): Reach {
  const queue: Step[] = starts.map((node) => ({ node }));
  const seen = new Set(starts.map(keyOf));
  const calls = new Map<string, Dangerous & { via: string[] }>();
  const checks = new Set<string>();
  for (const step of queue) {
    const { node } = step;
    const key = keyOf(node);
    const direct = known.get(key) ?? directOf(app, node);
    known.set(key, direct);
    for (const call of direct.calls) {
      const id = `${call.file}:${call.line}:${call.call}`;
      if (!calls.has(id)) calls.set(id, { ...call, via: viaOf(step) });
    }
    for (const name of direct.checks) checks.add(name);
    for (const lead of direct.leads) {
      const next = keyOf(lead);
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push({ node: lead, before: step });
    }
  }
  const files = new Set(queue.map(({ node }) => node.module.source.path));
  const signature = signatureOf(new Map([...seen].map((key) => [key, known.get(key) as Direct])));
  return { calls: [...calls.values()], checks: [...checks], files: [...files], signature };
}
