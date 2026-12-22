import { MAX_FILES } from './modules/find/walk.ts';
import type { App } from './modules/load.ts';
import type { MapWay } from './types.ts';

const READ: ReadonlyArray<[string, string]> = [
  ['next', 'Next.js'],
  ['express', 'Express'],
  ['fastify', 'Fastify'],
  ['hono', 'Hono'],
  ['koa', 'Koa'],
];

const NOT_READ: ReadonlyArray<[string, string]> = [
  ['@nestjs/core', 'NestJS'],
  ['nuxt', 'Nuxt'],
  ['@sveltejs/kit', 'SvelteKit'],
  ['astro', 'Astro'],
  ['@react-router/node', 'React Router'],
  ['@remix-run/node', 'Remix'],
  ['@trpc/server', 'tRPC'],
  ['@hapi/hapi', 'hapi'],
];

function declared(app: App, list: ReadonlyArray<[string, string]>): string[] {
  return list
    .filter(([name]) => app.packages.some(({ uses }) => Object.hasOwn(uses, name)))
    .map(([, title]) => title);
}

export function frameworksOf(app: App): string[] {
  return declared(app, READ);
}

/** What the map did not look at, or cannot follow. An empty list would be a lie. */
export function blindSpots(app: App, ways: readonly MapWay[]): string[] {
  const found: string[] = [];
  const unread = declared(app, NOT_READ);
  if (unread.length) found.push(`The routes of ${unread.join(', ')} are not read.`);
  const handed = new Map<string, number>();
  for (const { answeredBy } of ways)
    if (answeredBy) handed.set(answeredBy, (handed.get(answeredBy) ?? 0) + 1);
  for (const [name, count] of handed)
    found.push(
      `${count} way${count > 1 ? 's' : ''} in answered by ${name}, whose code is not read.`,
    );
  if (frameworksOf(app).includes('Next.js'))
    found.push('Layouts are not counted with their pages.');
  if (app.tooLarge.length) found.push(`Too large to read: ${app.tooLarge.join(', ')}.`);
  if (app.stopped) found.push(`Stopped after ${MAX_FILES.toLocaleString('en')} files.`);
  found.push(
    'Code inside packages, functions chosen at run time (handlers[name]()), dependency injection, and callbacks given to a library at start-up (passport strategies, database hooks) are not followed.',
  );
  return found;
}
