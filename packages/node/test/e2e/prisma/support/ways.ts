import type { Client } from './target.ts';

type Way = (db: Client, Prisma: Client, sql: string) => Promise<unknown>;

/** Every way an application can send SQL text of its own through Prisma. */
export const RAW_WAYS: Readonly<Record<string, Way>> = {
  $queryRawUnsafe: (db, _, sql) => db.$queryRawUnsafe(sql),
  $executeRawUnsafe: (db, _, sql) => db.$executeRawUnsafe(sql),
  '$queryRaw and Prisma.raw': (db, Prisma, sql) => db.$queryRaw`${Prisma.raw(sql)}`,
  '$queryRaw as a function': (db, Prisma, sql) => db.$queryRaw(Prisma.raw(sql)),
  '$queryRaw and a nested Prisma.sql': (db, Prisma, sql) =>
    db.$queryRaw`${Prisma.sql`${Prisma.raw(sql)}`}`,
  '$executeRaw and Prisma.raw': (db, Prisma, sql) => db.$executeRaw`${Prisma.raw(sql)}`,
  'a batch': (db, _, sql) => db.$transaction([db.$queryRawUnsafe(sql)]),
  'an interactive transaction': (db, _, sql) =>
    db.$transaction((tx: Client) => tx.$queryRawUnsafe(sql)),
  'an extended client': (db, _, sql) => db.$extends({}).$queryRawUnsafe(sql),
  'a method of an extension': (db, _, sql) =>
    db
      .$extends({
        client: {
          find(text: string) {
            return (this as Client).$queryRawUnsafe(text);
          },
        },
      })
      .find(sql),
};

const NAMES = 'SELECT name FROM users WHERE name =';

/** What an ordinary application does, its mistakes included. `mark` is the first placeholder. */
export const ORDINARY: Readonly<
  Record<string, (db: Client, Prisma: Client, value: string, mark: string) => Promise<unknown>>
> = {
  'a bound value': (db, _, v, mark) => db.$queryRawUnsafe(`${NAMES} ${mark}`, v),
  'a template': (db, _, v) => db.$queryRaw`SELECT name FROM users WHERE name = ${v}`,
  'a template in pieces': (db, Prisma, v) =>
    db.$queryRaw`SELECT ${Prisma.raw('name')} FROM users WHERE ${Prisma.sql`name = ${v}`} AND id IN (${Prisma.join([1, 2, 3])})`,
  'a write': (db, _, v) => db.$executeRaw`UPDATE users SET secret = secret WHERE name = ${v}`,
  'a write in text': (db, _, v, mark) =>
    db.$executeRawUnsafe(`UPDATE users SET secret = secret WHERE name = ${mark}`, v),
  'a model': (db, _, v) => db.user.findMany({ where: { name: v }, include: { posts: true } }),
  'a relation': (db, _, v) => db.user.findFirst({ where: { posts: { some: { title: v } } } }),
  'a fluent call': (db) => db.user.findUnique({ where: { id: 1 } }).posts(),
  'a batch': (db, _, v) =>
    db.$transaction([db.user.count(), db.$queryRaw`SELECT name FROM users WHERE name = ${v}`]),
  'a transaction': (db, _, v) =>
    db.$transaction(async (tx: Client) => {
      await tx.user.updateMany({ where: { name: v }, data: { secret: 's' } });
      await tx.$queryRaw`SELECT name FROM users WHERE name = ${v}`;
      throw new RangeError('taken back');
    }),
  'an extension': (db, _, v) =>
    db.$extends({ query: { $allOperations: ({ args, query }: Client) => query(args) } })
      .$queryRaw`SELECT name FROM users WHERE name = ${v}`,
  'a table that is not there': (db) => db.$queryRawUnsafe('SELECT * FROM nothing_here'),
  'a text for a template': (db) => db.$queryRaw('SELECT 1'),
  'no text': (db) => db.$queryRawUnsafe({ a: 1 }),
  'a wrong model call': (db) => db.user.findMany({ where: { nothing: 1 } }),
  'a duplicate': (db) => db.user.create({ data: { id: 1, name: 'x', secret: 'x' } }),
};
