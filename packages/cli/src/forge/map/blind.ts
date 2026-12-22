import { MAX_FILES } from './modules/find/walk/entry.ts';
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
  ['@adonisjs/core', 'AdonisJS'],
  ['@feathersjs/feathers', 'Feathers'],
  ['@tanstack/react-start', 'TanStack Start'],
  ['nitropack', 'Nitro'],
  ['next-connect', 'next-connect'],
  ['routing-controllers', 'routing-controllers'],
  ['@fastify/autoload', '@fastify/autoload (the prefix a folder gives)'],
  ['@apollo/server', 'Apollo Server'],
  ['graphql-yoga', 'GraphQL Yoga'],
  ['socket.io', 'Socket.IO'],
  ['ws', 'ws'],
];

const SHOWN = 5;

/** The first few of a list, and how many more there are. */
export function namesOf(list: readonly string[]): string {
  const more = list.length - SHOWN;
  return `${list.slice(0, SHOWN).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
}

function declared(app: App, list: ReadonlyArray<[string, string]>): string[] {
  return list
    .filter(([name]) => app.packages.some(({ uses }) => Object.hasOwn(uses, name)))
    .map(([, title]) => title);
}

export function frameworksOf(app: App): string[] {
  return declared(app, READ);
}

/** The files that were left out, or only half understood. */
function unreadFiles({ modules, tooLarge, skipped }: App): string[] {
  const unclear = [...modules.values()].filter(({ source }) => source.unbalanced);
  const lists: Array<[string, readonly string[]]> = [
    ['Too large to read', tooLarge],
    ['Links and files that could not be opened, not read', skipped],
    ['Read only in part, for code the map does not understand', unclear.map((m) => m.source.path)],
  ];
  return lists.flatMap(([what, files]) => (files.length ? [`${what}: ${namesOf(files)}.`] : []));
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
    found.push('Layouts, templates and error pages are not counted with their pages.');
  found.push(...unreadFiles(app));
  if (app.stopped) found.push(`Stopped after ${MAX_FILES.toLocaleString('en')} files.`);
  found.push(
    'Code inside packages, functions chosen at run time (handlers[name]()), dependency injection, and callbacks given to a library at start-up (passport strategies, database hooks, Fastify decorators) are not followed.',
  );
  return found;
}
