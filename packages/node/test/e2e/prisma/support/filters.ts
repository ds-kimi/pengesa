import type { Client } from './target.ts';

type Body = Record<string, unknown>;
type Work = (db: Client, body: Body) => Promise<unknown>;

/** Handlers that hand a field of the body over as it came, each with a body that reaches rows it must not. */
export const CONFUSED: Readonly<Record<string, [Work, Body]>> = {
  'a login': [
    (db, { name, secret }) => db.user.findFirst({ where: { name, secret } }),
    { name: 'ada', secret: { not: '' } },
  ],
  'a login with an empty filter': [
    (db, { name, secret }) => db.user.findFirst({ where: { name, secret } }),
    { name: 'ada', secret: {} },
  ],
  'a login that compares a column with itself': [
    (db, { name, secret }) => db.user.findFirst({ where: { name, secret } }),
    { name: 'ada', secret: { equals: { _ref: 'secret', _container: 'User' } } },
  ],
  'a login by id': [
    (db, { id, secret }) => db.user.findUnique({ where: { id, secret } }),
    { id: 1, secret: { not: '' } },
  ],
  'a reset token': [
    (db, { secret }) => db.user.findFirstOrThrow({ where: { secret } }),
    { secret: { startsWith: 's' } },
  ],
  updateMany: [
    (db, { name }) => db.user.updateMany({ where: { name }, data: { secret: 'taken' } }),
    { name: { contains: '' } },
  ],
  update: [
    (db, { id, secret }) => db.user.update({ where: { id, secret }, data: { secret: 'taken' } }),
    { id: 1, secret: { gt: '' } },
  ],
  deleteMany: [
    (db, { title }) => db.post.deleteMany({ where: { title } }),
    { title: { notIn: [] } },
  ],
  count: [(db, { secret }) => db.user.count({ where: { secret } }), { secret: { lt: '~' } }],
  'a relation': [
    (db, { title }) => db.user.findMany({ where: { posts: { some: { title } } } }),
    { title: { endsWith: '' } },
  ],
  'a relation of one': [
    (db, { name }) => db.post.findMany({ where: { author: { name } } }),
    { name: { not: '' } },
  ],
  'a relation that is read': [
    (db, { title }) => db.user.findMany({ include: { posts: { where: { title } } } }),
    { title: { not: '' } },
  ],
  'a row to connect': [
    (db, { id, secret }) =>
      db.post.update({ where: { id: 1 }, data: { author: { connect: { id, secret } } } }),
    { id: 2, secret: { not: '' } },
  ],
  'rows of a relation to delete': [
    (db, { title }) =>
      db.user.update({ where: { id: 1 }, data: { posts: { deleteMany: { title } } } }),
    { title: { not: '' } },
  ],
  'a condition among others': [
    (db, { secret }) => db.user.findMany({ where: { AND: [{ id: 1 }, { OR: [{ secret }] }] } }),
    { secret: { not: '' } },
  ],
  'a transaction': [
    (db, { secret }) => db.$transaction((tx: Client) => tx.user.findMany({ where: { secret } })),
    { secret: { not: '' } },
  ],
  'an extended client': [
    (db, { secret }) => db.$extends({}).user.findMany({ where: { secret } }),
    { secret: { not: '' } },
  ],
};

const table: Work = async (db, { q, names, from, sort = 'asc', page = 0 }) => {
  const where = {
    ...(q ? { OR: [{ name: { contains: q } }, { secret: { startsWith: q } }] } : {}),
    ...(names ? { name: { in: names } } : {}),
    ...(from ? { id: { gte: Number(from), lt: 100 } } : {}),
    NOT: { name: { equals: 'nobody' } },
  };
  const rows = { where, orderBy: { name: sort }, take: 2, skip: Number(page) * 2 };
  return db.$transaction([db.user.findMany(rows), db.user.count({ where })]);
};

const WORDS = ['ada', 'not', 'in', 'contains', "O'Brien", 'gte', '{"not":""}', '', 'some', 'AND'];

/** The requests of a small administration, some with fields that are named like operators. */
export const ADMIN: ReadonlyArray<[Work, Body]> = WORDS.flatMap(
  (q, i): Array<[Work, Body]> => [
    [table, { q, sort: i % 2 ? 'asc' : 'desc', page: i % 3 }],
    [table, { names: [q, 'ada'], from: String(i) }],
    [table, { q, contains: q, not: 'x', in: [q] }],
    [(db, { contains }) => db.user.findMany({ where: { name: { contains } } }), { contains: q }],
    [(db, { id }) => db.user.findMany({ where: { id } }), { id: { gte: i, not: 3 } }],
    [
      (db, { name, secret }) => db.user.findFirst({ where: { name, secret } }),
      { name: q, secret: q },
    ],
    [
      (db, { name }) => db.post.findMany({ where: { author: { is: { name: { not: name } } } } }),
      { name: q },
    ],
  ],
);
