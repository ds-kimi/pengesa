import { accessCheck } from '../calls/auth.ts';
import { type Dangerous, dangerousCall } from '../calls/dangerous.ts';
import { type App, chainsIn, type Module } from '../modules/load.ts';
import type { Span } from '../read/expression.ts';
import { placeOf } from './follow.ts';

/** A piece of code: a function, a method, a handler written in place. */
export interface Node extends Span {
  module: Module;
  /** How the code that led here calls it. */
  name: string;
}

/** What one piece of code does itself, and where it leads. */
interface Direct {
  calls: Dangerous[];
  checks: string[];
  leads: Node[];
}

/** What a way into the app may reach. */
export interface Reach {
  /** `via`: the functions on the way, outermost first. */
  calls: Array<Dangerous & { via: string[] }>;
  checks: string[];
  files: string[];
}

export type Known = Map<string, Direct>;

const keyOf = ({ module, from, to }: Node) => `${module.source.path}:${from}-${to}`;

/** Code marked `use client` runs in the browser, whatever imports it. */
const runsHere = (module: Module) => module.directive !== 'use client';

function directOf(app: App, node: Node): Direct {
  const { module } = node;
  const direct: Direct = { calls: [], checks: [], leads: [] };
  for (const chain of chainsIn(module, node)) {
    const place = placeOf(app, module, chain);
    const call = dangerousCall(app, module, chain, place);
    if (call) direct.calls.push(call);
    const check = accessCheck(module.source, chain);
    if (check) direct.checks.push(check);
    // `const { find } = users` takes one method: `find` leads there, `users` to all of them.
    const isTaken = module.opened.has(chain.at) && !chain.steps.some((step) => step.call);
    if (isTaken && chain.root.call === undefined) continue;
    if (place && !('package' in place) && runsHere(place.module)) {
      const { span, decl } = place;
      // Naming a class makes or types an object; its methods are reached by their own calls.
      const made = decl.kind === 'class' && span === decl ? decl.members.get('constructor') : span;
      const name = [chain.root, ...chain.steps].map((step) => step.name).join('.');
      if (made) direct.leads.push({ module: place.module, name, from: made.from, to: made.to });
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
  return { calls: [...calls.values()], checks: [...checks], files: [...files] };
}
