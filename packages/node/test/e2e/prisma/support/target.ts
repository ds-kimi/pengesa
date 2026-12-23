import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** A version of Prisma on a database, with a driver adapter or its own engine. */
export interface Target {
  prisma: 5 | 6 | 7;
  provider: 'sqlite' | 'postgresql' | 'mysql';
  adapter?: 'pg' | 'better-sqlite3';
}

const FIELDS = `
  id     Int    @id
  name   String
  secret String`;

const schema = ({ prisma, provider }: Target) => `
generator client {
  provider = "prisma-client-js"
  output   = "./generated"
}
datasource db {
  provider = "${provider}"${prisma === 7 ? '' : '\n  url = env("DATABASE_URL")'}
}
model User {${FIELDS}
  posts  Post[]
  @@map("users")
}
model Post {
  id       Int    @id
  title    String
  authorId Int    @map("author_id")
  author   User   @relation(fields: [authorId], references: [id])
  @@map("posts")
}
`;

export const SEED: readonly string[] = [
  'CREATE TABLE users (id INT PRIMARY KEY, name VARCHAR(64) NOT NULL, secret VARCHAR(64) NOT NULL)',
  'CREATE TABLE posts (id INT PRIMARY KEY, title VARCHAR(64) NOT NULL, author_id INT NOT NULL)',
  "INSERT INTO users VALUES (1, 'ada', 's1'), (2, 'O''Brien', 's2'), (3, 'select', 's3')",
  "INSERT INTO posts VALUES (1, 'first', 1), (2, 'second', 2)",
];

// The shape of a generated client is only known once it is generated.
// biome-ignore lint/suspicious/noExplicitAny: see above.
export type Client = any;

export interface Installed {
  root: string;
  Prisma: Client;
  /** A client of its own on `url`, with its query log on. */
  connect(url: string): Client;
  remove(): void;
}

const ADAPTERS = { pg: 'PrismaPg', 'better-sqlite3': 'PrismaBetterSqlite3' } as const;

/** Installs Prisma as an application would, outside this repository, and generates its client. */
export async function installPrisma(target: Target): Promise<Installed> {
  const { prisma, adapter } = target;
  const root = mkdtempSync(join(tmpdir(), `pengesa-prisma${prisma}-`));
  const remove = () => rmSync(root, { recursive: true, force: true });
  writeFileSync(join(root, 'package.json'), '{"private":true}');
  writeFileSync(join(root, 'schema.prisma'), schema(target));
  const names = ['prisma', '@prisma/client', ...(adapter ? [`@prisma/adapter-${adapter}`] : [])];
  const wanted = names.map((name) => `${name}@${prisma}`);
  const options = { cwd: root, env: { ...process.env, DATABASE_URL: 'file:./x.db' } };
  await run('npm', ['install', '--no-audit', '--no-fund', '--prefer-offline', ...wanted], options);
  const cli = join(root, 'node_modules', 'prisma', 'build', 'index.js');
  await run(process.execPath, [cli, 'generate', '--schema', 'schema.prisma'], options);
  const load = createRequire(join(root, 'package.json'));
  const connect = (url: string) => {
    const { PrismaClient } = load('./generated');
    const log = [{ emit: 'event', level: 'query' }];
    if (!adapter) return new PrismaClient({ log, datasources: { db: { url } } });
    const Adapter = load(`@prisma/adapter-${adapter}`)[ADAPTERS[adapter]];
    const to = adapter === 'pg' ? { connectionString: url } : { url };
    return new PrismaClient({ log, adapter: new Adapter(to) });
  };
  return {
    root,
    remove,
    connect,
    get Prisma() {
      return load('./generated').Prisma;
    },
  };
}
