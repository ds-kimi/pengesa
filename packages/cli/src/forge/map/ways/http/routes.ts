import type { Module } from '../../modules/load.ts';
import type { Chain, Step } from '../../read/chains.ts';
import { argumentsOf, type Span } from '../../read/expression.ts';
import { membersOf } from '../../read/members.ts';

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

/** A route as the router that holds it knows it. */
export interface OwnRoute {
  methods: string[];
  /** Without the prefix of the router. */
  paths: string[];
  line: number;
  /** The handlers and the middleware given with them. */
  code: Span;
}

/** The paths an argument gives: a text, a list of texts, a pattern, or a name in parentheses. */
export function textsOf({ source }: Module, { from, to }: Span, names = true): string[] {
  const { toks } = source;
  const first = toks[from];
  if (first?.k === 's') return from === to ? [first.v] : [];
  if (first?.k === 'r') return [`/${first.v}/`];
  if (first?.v === '[')
    return toks.slice(from, to + 1).flatMap(({ k, v }) => (k === 's' ? [v] : []));
  if (first?.v === '`')
    return [
      toks
        .slice(from + 1, to)
        .map(({ k, v }) => (k === 't' ? v : v === '${' ? ':' : k === 'w' ? v : ''))
        .join(''),
    ];
  if (names && first?.k === 'w' && from === to) return [`(${first.v})`];
  return [];
}

/** True for code to run: a function, or a name that may be one. Not options, not a text. */
function runs({ source }: Module, { from, to }: Span): boolean {
  const { toks } = source;
  if (toks[from]?.v === '{' || toks[from]?.k !== 'w')
    return toks[from]?.v === '(' || toks[from]?.v === '[';
  return !/^(true|false|null|undefined)$/.test(toks[from]?.v ?? '') || to > from;
}

/** Fastify's `route({ method, url, handler })`. */
function asObject(module: Module, step: Step, [first]: Span[]): OwnRoute | undefined {
  if (!first || module.source.toks[first.from]?.v !== '{') return undefined;
  const members = membersOf(module.source, first.from);
  const value = (name: string) => {
    const span = members.get(name);
    return span ? textsOf(module, { from: span.from + 2, to: span.to }) : [];
  };
  const paths = [...value('url'), ...value('path')];
  if (!paths.length || !members.has('handler')) return undefined;
  return { methods: value('method'), paths, line: step.line, code: first };
}

/** The routes one chain adds: `app.get('/x', h)`, `app.route('/x').get(h).post(h)`, `app.on('GET', '/x', h)`. */
export function routesIn(module: Module, chain: Chain): OwnRoute[] {
  const found: OwnRoute[] = [];
  let base: string[] | undefined;
  for (const step of chain.steps) {
    if (step.call === undefined || module.source.toks[step.call]?.v !== '(') continue;
    const args = argumentsOf(module.source, step.call);
    const { line } = step;
    const [first, second] = args;
    const last = args.at(-1);
    if (step.name === 'route' || step.name === 'routes') {
      if (args.length === 1 && first) base = textsOf(module, first);
      const whole = asObject(module, step, args);
      if (whole) found.push(whole);
    }
    const isOn = step.name === 'on' && args.length > 2 && first && second;
    const verb = Object.hasOwn(VERBS, step.name) ? VERBS[step.name] : undefined;
    if ((!verb && !isOn) || !first || !last || !runs(module, last)) continue;
    const own = args.length > 1 ? textsOf(module, isOn && second ? second : first) : [];
    const paths = own.length && !base ? own : base;
    if (!paths?.length) continue;
    const from = paths === own ? (args[isOn ? 2 : 1] as Span).from : first.from;
    const methods = isOn ? textsOf(module, first, false) : [verb as string];
    found.push({ methods, paths, line, code: { from, to: last.to } });
  }
  return found;
}
