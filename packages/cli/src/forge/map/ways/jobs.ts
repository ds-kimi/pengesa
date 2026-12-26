import type { App, Module } from '../modules/load.ts';
import { firstIn } from '../modules/within.ts';
import { placeOf } from '../reach/follow.ts';
import type { Chain, Step } from '../read/chains.ts';
import { argumentsOf } from '../read/expression.ts';
import { lineAt, nodeAt, type Way } from './way.ts';

// The package, and the call or class that takes the work to do.
const STARTERS: ReadonlyArray<[RegExp, RegExp]> = [
  [
    /^(node-cron|cron|croner|node-schedule|cronie|toad-scheduler)$/,
    /^(schedule|scheduleJob|CronJob|Cron|job)$/,
  ],
  [
    /^(bullmq|bull|bee-queue|pg-boss|graphile-worker|agenda|@hokify\/agenda)$/,
    /^(Worker|process|work|define|run)$/,
  ],
  [
    /^(inngest|@trigger\.dev\/sdk.*|@upstash\/(qstash|workflow).*)$/,
    /^(createFunction|task|schedules|serve)$/,
  ],
  [/^pengesa(\/.*)?$/, /^guardJob$/],
];

/** The step of `chain` that gives work to a scheduler or a queue. */
function starter(app: App, module: Module, chain: Chain): Step | undefined {
  const steps = [chain.root, ...chain.steps].filter(({ call }) => call !== undefined);
  if (!steps.length) return undefined;
  const place = placeOf(app, module, { ...chain, steps: [] });
  let from = place && 'package' in place ? place.package : undefined;
  if (place && !('package' in place) && place.decl.init !== undefined) {
    // `const queue = new Queue('mail')`, then `queue.process(…)`.
    const { init } = place.decl;
    const made = firstIn(place.module, { from: init, to: init + 1 });
    const origin = made && placeOf(app, place.module, { ...made, steps: [] });
    from = origin && 'package' in origin ? origin.package : undefined;
  }
  const names = STARTERS.find(([pattern]) => from !== undefined && pattern.test(from))?.[1];
  return names && steps.find(({ name }) => names.test(name));
}

/** Work that no request starts: schedules, queue workers and `guardJob()`. */
export function jobWays(app: App, module: Module): Way[] {
  const { source } = module;
  const found: Way[] = [];
  for (const chain of module.chains) {
    const step = starter(app, module, chain);
    if (step?.call === undefined || source.toks[step.call]?.v !== '(') continue;
    const args = argumentsOf(source, step.call);
    const label = args.map(({ from }) => source.toks[from]).find((tok) => tok?.k === 's')?.v;
    const work = { from: step.call, to: source.match[step.call] as number };
    found.push({
      kind: 'job',
      path: label ? `${step.name} ${label}` : step.name,
      file: source.path,
      line: lineAt(module, chain.at),
      starts: [nodeAt(module, step.name, work)],
      before: [],
      ...(step.name === 'guardJob' && label !== undefined && { guard: label }),
    });
  }
  return found;
}
