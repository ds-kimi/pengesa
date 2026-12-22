import { accessCheck } from '../calls/auth.ts';
import { type Dangerous, dangerousCall } from '../calls/dangerous.ts';
import { type App, chainsIn, type Module } from '../modules/load.ts';
import { printOf } from '../print/print.ts';
import type { Chain } from '../read/chains.ts';
import { type Place, placeOf } from './follow.ts';
import { type Direct, type Known, keyOf, type Lead, type Node, signatureOf } from './signature.ts';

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

function directOf(app: App, node: Node): Direct {
  const { module } = node;
  const direct: Direct = { calls: [], prints: [], checks: [], leads: [] };
  for (const chain of chainsIn(module, node)) {
    const place = placeOf(app, module, chain);
    const call = dangerousCall(app, module, chain, place);
    if (call) {
      direct.calls.push(call.made);
      direct.prints.push(call.print);
    }
    const check = accessCheck(module.source, chain);
    if (check) direct.checks.push(check);
    // `const { find } = users` takes one method: `find` leads there, `users` to all of them.
    const isTaken = module.opened.has(chain.at) && !chain.steps.some((step) => step.call);
    if (isTaken && chain.root.call === undefined) continue;
    if (place && !('package' in place) && runsHere(place.module)) {
      const lead = leadTo(app, module, chain, place);
      if (lead) direct.leads.push(lead);
    }
  }
  return direct;
}

/**
 * Everything the code in `starts` may reach, breadth first, so that `via`
 * is the shortest way there. It follows names, not values: a branch never
 * taken counts, which is why the map says "may".
 */
export function reachOf(app: App, starts: readonly Node[], known: Known): Reach {
  const queue = starts.map((node) => ({ node, via: [] as string[] }));
  const seen = new Set(starts.map(keyOf));
  const calls = new Map<string, Dangerous & { via: string[] }>();
  const checks = new Set<string>();
  for (const { node, via } of queue) {
    const key = keyOf(node);
    const direct = known.get(key) ?? directOf(app, node);
    known.set(key, direct);
    for (const call of direct.calls) {
      const id = `${call.file}:${call.line}:${call.call}`;
      if (!calls.has(id)) calls.set(id, { ...call, via });
    }
    for (const name of direct.checks) checks.add(name);
    for (const lead of direct.leads) {
      const next = keyOf(lead);
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push({ node: lead, via: [...via, lead.name] });
    }
  }
  const files = new Set(queue.map(({ node }) => node.module.source.path));
  const signature = signatureOf(new Map([...seen].map((key) => [key, known.get(key) as Direct])));
  return { calls: [...calls.values()], checks: [...checks], files: [...files], signature };
}
