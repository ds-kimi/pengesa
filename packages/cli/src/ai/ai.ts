import { parseArgs } from 'node:util';
import { type AiFetch, describeRequest, type Provider, resolveProvider, send } from '@pengesa/ai';
import { DEFAULT_EVENTS_FILE } from '@pengesa/node';
import { missing } from '../events/read/files.ts';
import type { Io } from '../output.ts';
import { eventsOf, type Selection } from './select.ts';
import { TASKS, type Task } from './tasks/index.ts';

export const AI_HELP: string = `Usage: pengesa ai <explain|triage|suggest|report> [files...] [options]

Optional help from a language model, run by you, never by the app: no AI
call can allow or block a request. Events are redacted again before they
leave the machine (secrets, emails, tokens; client addresses replaced by
client-1, client-2...). Use --dry-run to see the exact request first.

  explain    Explain one event in plain words (--event N, 1 = newest)
  triage     Sort recent flagged events into attacks and false positives
  suggest    For one event: verdict, and a config change to apply by hand
  report     A short written summary of the period

  files              Default: ${DEFAULT_EVENTS_FILE}
  --since <time>     30m, 24h, 7d, 2w or a date. Default: 7d
  --event <n>        For explain and suggest. Default: 1
  --limit <n>        For triage: newest flagged events sent, 1 to 200.
                     Default: 50
  --provider <name>  anthropic, openai or ollama. Default: PENGESA_AI_PROVIDER,
                     else whichever of ANTHROPIC_API_KEY, OPENAI_API_KEY is set
  --model <id>       Default: PENGESA_AI_MODEL; claude-opus-5-5 for anthropic.
                     Required for openai and ollama
  --base-url <url>   Another endpoint for the same API (PENGESA_AI_BASE_URL)
  --dry-run          Print the request that would be sent, send nothing
`;

const OPTIONS = {
  since: { type: 'string', default: '7d' },
  event: { type: 'string', default: '1' },
  limit: { type: 'string', default: '50' },
  provider: { type: 'string' },
  model: { type: 'string' },
  'base-url': { type: 'string' },
  'dry-run': { type: 'boolean' },
  help: { type: 'boolean' },
} as const;

// A dry run shows the request without sending it, so it needs no key; the
// placeholder never leaves the machine and is masked in the output anyway. It
// is given only where no key says which provider a real run would use.
function dryRunEnv(named: string | undefined): NodeJS.ProcessEnv {
  const env = { ...process.env };
  const name = named ?? env.PENGESA_AI_PROVIDER;
  const hasAnthropic = env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN;
  if (name === 'openai') env.OPENAI_API_KEY ||= 'dry-run';
  else if (!hasAnthropic && (name || !env.OPENAI_API_KEY)) env.ANTHROPIC_API_KEY = 'dry-run';
  return env;
}

function providerFor(
  values: { provider?: string; model?: string; 'base-url'?: string },
  dryRun: boolean,
): Provider {
  const env = dryRun ? dryRunEnv(values.provider) : process.env;
  return resolveProvider(
    { provider: values.provider, model: values.model, baseUrl: values['base-url'] },
    env,
  );
}

function dryRunText(provider: Provider, task: Task): string {
  return `Dry run: nothing sent. ${provider.name} ${provider.model} would receive:\n\n${describeRequest(provider.build(task.prompt))}`;
}

/** `pengesa ai <task>`. */
export async function ai(argv: readonly string[], io: Io, cwd: string): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    options: OPTIONS,
    allowPositionals: true,
  });
  const [name, ...files] = positionals;
  const build = name && Object.hasOwn(TASKS, name) ? TASKS[name] : undefined;
  if (values.help || !build) {
    io.out(AI_HELP);
    return values.help ? 0 : 1;
  }
  const selection: Selection = {
    files,
    since: values.since,
    event: Number(values.event),
    limit: Number(values.limit),
  };
  io.err(missing(files.length ? files : [DEFAULT_EVENTS_FILE], cwd));
  const { events, period } = eventsOf(selection, cwd);
  const task = build(events, selection, period);
  const dryRun = values['dry-run'] === true;
  const provider = providerFor(values, dryRun);
  const output = dryRun
    ? dryRunText(provider, task)
    : task.render(await send(provider, task.prompt, fetch as unknown as AiFetch));
  io.out(output);
  return 0;
}
