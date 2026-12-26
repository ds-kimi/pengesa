import type { App, Module } from '../../../modules/load.ts';
import type { Chain, Step } from '../../../read/chains.ts';
import { argumentsOf, type Span } from '../../../read/expression.ts';
import { membersOf } from '../../../read/members.ts';
import { checksIn } from './checks.ts';
import { asObject } from './object.ts';
import { textsOf } from './texts.ts';

const VERBS: Readonly<Record<string, string>> = {
  get: 'GET',
  post: 'POST',
  put: 'PUT',
  patch: 'PATCH',
  delete: 'DELETE',
  del: 'DELETE',
  options: 'OPTIONS',
  head: 'HEAD',
  all: 'ANY',
  any: 'ANY',
};

/** Methods with names that other objects have too: only `search('/x', show)` is one, not `db.query(sql, done)`. */
const RARE =
  /^(?:query|search|trace|copy|lock|unlock|move|merge|link|unlink|mkcol|propfind|proppatch|report|purge)$/;

/** A route as the router that holds it knows it. */
export interface OwnRoute {
  methods: string[];
  /** Without the prefix of the router. */
  paths: string[];
  line: number;
  /** The handlers and the middleware given with them. */
  code: Span;
  /** Checks of the caller given with it: `get('/x', requireUser, show)`. */
  checks: string[];
  /** The file `code` is in. */
  module: Module;
}

/** True for code to run: a function, a name that may be one, or `{ handler }`. Not options, not a text. */
function runs({ source }: Module, { from: start, to }: Span): boolean {
  const { toks } = source;
  // `get('/x', ...handlers)`.
  const from = toks[start]?.v === '...' ? start + 1 : start;
  if (toks[from]?.v === '{') return membersOf(source, from).has('handler');
  if (toks[from]?.k !== 'w') return toks[from]?.v === '(' || toks[from]?.v === '[';
  return !/^(true|false|null|undefined)$/.test(toks[from]?.v ?? '') || to > from;
}

/** `get('/x', a, b)`, `get(b)` after `route('/x')` or another path, `on('GET', '/x', b)`. */
function asCall(
  app: App,
  module: Module,
  step: Step,
  args: Span[],
  base: string[],
  isFixed: boolean,
): OwnRoute | undefined {
  const isOn = step.name === 'on' && args.length > 2;
  const [first] = args;
  // `mutex.lock()` takes nothing.
  const isRare = first && RARE.test(step.name) && textsOf(module, first, false)[0]?.startsWith('/');
  const verb = isRare ? step.name : Object.hasOwn(VERBS, step.name) ? VERBS[step.name] : undefined;
  const last = args.at(-1);
  if ((!verb && !isOn) || !last || !runs(module, last)) return undefined;
  const given = args.map((arg) => textsOf(module, arg));
  // Koa gives a route a name before its path: `get('invoice', '/invoices/:id', show)`.
  const isNamed = !isOn && args.length > 2 && !/^[/(*]/.test(given[0]?.[0] ?? '/');
  const at = isOn || (isNamed && given[1]?.[0]?.startsWith('/')) ? 1 : 0;
  const own = args.length > 1 && !isFixed ? (given[at] ?? []) : [];
  const paths = own.length ? own : base;
  const code = args.slice(own.length ? at + 1 : 0);
  if (!paths.length || !code[0]) return undefined;
  const methods = isOn ? textsOf(module, args[0] as Span, false) : [verb as string];
  // The last one is the handler, or an object that also holds what runs before it.
  const isObject = module.source.toks[last.from]?.v === '{';
  const checks = checksIn(app, module, isObject ? code : code.slice(0, -1));
  const span = { from: code[0].from, to: last.to };
  return { methods, paths, line: step.line, code: span, checks, module };
}

/** The routes one chain adds: `app.get('/x', h)`, `app.route('/x').get(h).post(h)`, `app.on('GET', '/x', h)`. */
export function routesIn(app: App, module: Module, chain: Chain): OwnRoute[] {
  const found: OwnRoute[] = [];
  let base: string[] = [];
  // After `route('/x')` every argument is code, `get(requireUser, show)` too.
  let isFixed = false;
  for (const step of chain.steps) {
    if (step.call === undefined || module.source.toks[step.call]?.v !== '(') continue;
    const args = argumentsOf(module.source, step.call);
    const [first] = args;
    const isRoute = step.name === 'route' || step.name === 'routes';
    if (isRoute && args.length === 1 && first) {
      base = textsOf(module, first);
      isFixed = base.length > 0;
    }
    const route = isRoute
      ? asObject(app, module, step, args)
      : asCall(app, module, step, args, base, isFixed);
    if (!route) continue;
    found.push(route);
    // Hono: `app.get('/x', a).post(b)` answers both on `/x`.
    base = route.paths;
  }
  return found;
}
