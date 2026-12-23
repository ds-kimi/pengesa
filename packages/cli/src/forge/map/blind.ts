import { MAX_FILES } from './modules/find/walk/entry.ts';
import type { App } from './modules/load.ts';
import { plural } from './output/words.ts';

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

const TOOLS: ReadonlyArray<[string, string]> = [
  ['@modelcontextprotocol/sdk', 'MCP'],
  ['@modelcontextprotocol/server', 'MCP'],
  ['ai', 'AI SDK'],
];

/** Something the map does not see. */
export interface Spot {
  line: string;
  /** The same without the names of files and packages, for a page that is shared. */
  unnamed?: string;
}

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
function unreadFiles({ modules, tooLarge, skipped }: App): Spot[] {
  const unclear = [...modules.values()].filter(({ source }) => source.unbalanced);
  const lists: Array<[string, readonly string[], string]> = [
    ['Too large to read', tooLarge, 'too large to read'],
    [
      'Links and files that could not be opened, not read',
      skipped,
      'not read: a link, or it could not be opened',
    ],
    [
      'Read only in part, for code the map does not understand',
      unclear.map((m) => m.source.path),
      'read only in part, for code the map does not understand',
    ],
  ];
  return lists.flatMap(([what, files, short]) =>
    files.length
      ? [
          {
            line: `${what}: ${namesOf(files)}.`,
            unnamed: `${plural(files.length, 'file')} ${short}.`,
          },
        ]
      : [],
  );
}

/** What the map did not look at, or cannot follow. An empty list would be a lie. */
export function blindSpots(app: App): Spot[] {
  const unread = declared(app, NOT_READ);
  const always =
    'Code inside packages, functions chosen at run time (handlers[name]()), dependency injection, and callbacks given to a library at start-up (passport strategies, database hooks, Fastify decorators) are not followed.';
  const tools =
    'Tools of a model are listed where registerTool(), tool() or guardTool() is called with a name. What other code hands to a server or a model is not.';
  const pages = 'Layouts, templates and error pages are not counted with their pages.';
  return [
    ...(unread.length ? [{ line: `The routes of ${unread.join(', ')} are not read.` }] : []),
    ...(frameworksOf(app).includes('Next.js') ? [{ line: pages }] : []),
    ...(declared(app, TOOLS).length ? [{ line: tools }] : []),
    ...unreadFiles(app),
    ...(app.stopped ? [{ line: `Stopped after ${MAX_FILES.toLocaleString('en')} files.` }] : []),
    { line: always },
  ];
}
