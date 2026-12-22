import { SINK_RULES } from '../../../packages/core/src/index.ts';
import { startNext } from '../../../packages/next/test/e2e/support/server.ts';
import { rulesFor } from '../../../packages/rules/src/index.ts';
import { Client, type Site } from './client.ts';
import { type Services, startServices } from './services.ts';
import type { Target, TestApp } from './types.ts';

const SITES: Record<TestApp['name'], Omit<Site, 'url'>> = {
  shop: { host: 'www.fernhill.example', loginPath: '/api/login', password: 'fernhill' },
  clinic: { host: 'www.northgate.example', loginPath: '/api/session', password: 'northgate' },
};
const SECRETS = { cron: 'cron-secret-for-tests', lab: 'lab-secret-for-tests' };

export interface Outcome {
  /** `true` when the attack got what it wanted, or the visit was served. */
  worked: boolean;
  /** Ids of the rules and detectors that reported or refused something. */
  rules: string[];
}

export interface RunningApp {
  target: Target;
  /** Runs one step alone, and says which rules spoke during it. */
  observe(step: (target: Target) => Promise<boolean>): Promise<Outcome>;
  stop(): Promise<void>;
}

/** Every built-in rule in block mode, and the ids given in `more`. */
export function allBlocking(more: readonly string[] = []): Record<string, 'block'> {
  const builtIn = [...rulesFor({}), ...Object.values(SINK_RULES)].map(({ id }) => id);
  return Object.fromEntries([...builtIn, ...more].map((id) => [id, 'block' as const]));
}

function environment(services: Services, rules: Record<string, string>): Record<string, string> {
  return {
    GUARD_MODE: 'block',
    PENGESA_RULES: JSON.stringify(rules),
    CRON_SECRET: SECRETS.cron,
    JOB_KEY: SECRETS.cron,
    LAB_SECRET: SECRETS.lab,
    SESSION_SECRET: 'session-secret-for-tests',
    MAIL_URL: `http://127.0.0.1:${services.port}/mail`,
  };
}

function targetAt(url: string, name: TestApp['name'], services: Services): Target {
  let visitors = 0;
  return {
    visitor: () => new Client({ ...SITES[name], url }, `198.51.100.${++visitors % 250}`),
    mails: () => services.mails,
    internal: services,
    secrets: SECRETS,
  };
}

const idsIn = (events: Array<Record<string, unknown>>) => [
  ...new Set(
    events.flatMap(({ findings }) =>
      (findings as Array<{ ruleId: string }>).map(({ ruleId }) => ruleId),
    ),
  ),
];

/** Starts the built app in `dir`, with `rules` in block mode, next to its services. */
export async function startApp(
  name: TestApp['name'],
  dir: string,
  rules: Record<string, string>,
): Promise<RunningApp> {
  const services = await startServices();
  const server = await startNext(dir, environment(services, rules)).catch(async (error) => {
    await services.stop();
    throw error;
  });
  const target = targetAt(server.url, name, services);
  return {
    target,
    async observe(step) {
      const before = server.events().length;
      const worked = await step(target);
      // An event is written once its request is done; wait for the last one.
      await new Promise((resolve) => setTimeout(resolve, 200));
      return { worked, rules: idsIn(server.events().slice(before)) };
    },
    async stop() {
      await server.stop();
      await services.stop();
    },
  };
}
