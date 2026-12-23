import { expect, it } from 'vitest';
import { detectPrismaInjection, prismaCallOperators } from '../src/index.ts';
import { flattenJson } from '../src/request/body/parse/json.ts';
import type { UserValue } from '../src/request/body/types.ts';

const models = {
  User: { id: 'Int', name: 'String', secret: 'String', age: 'Int', posts: 'Post', home: 'Address' },
  Post: { id: 'Int', title: 'String', author: 'User' },
  Address: { street: 'String' },
};
const title = { not: '' };

const found = (args: unknown, body: unknown) => {
  const values: UserValue[] = [];
  flattenJson(body, values);
  return detectPrismaInjection(prismaCallOperators(args, 'User', models), values);
};

it.each([
  ['include', { include: { posts: { where: { title } } } }],
  [
    'select in select',
    { select: { posts: { select: { author: { include: { posts: { where: { title } } } } } } } },
  ],
  ['a count', { select: { _count: { select: { posts: { where: { title } } } } } }],
  ['having', { by: ['name'], having: { AND: [{ posts: { some: { title } } }] } }],
  ['a cursor', { cursor: { id: 1, posts: { some: { title } } } }],
  ['connect', { data: { posts: { connect: [{ id: 1 }, { id: 2, title }] } } }],
  [
    'connectOrCreate',
    { data: { posts: { connectOrCreate: { where: { id: 1, title }, create: {} } } } },
  ],
  ['updateMany', { data: { posts: { updateMany: [{ where: { title }, data: {} }] } } }],
  [
    'upsert',
    {
      create: {},
      update: { posts: { upsert: { where: { id: 1, title }, create: {}, update: {} } } },
    },
  ],
  [
    'a write in a write',
    { data: { posts: { create: { author: { connect: { id: 1, posts: { some: { title } } } } } } } },
  ],
  [
    'a write under data',
    {
      data: {
        posts: {
          update: {
            where: { id: 1 },
            data: { author: { update: { posts: { deleteMany: { title } } } } },
          },
        },
      },
    },
  ],
])('finds an operator in %s', (_, args) => {
  expect(found(args, { title })).toMatchObject({ unsure: false });
  expect(found(args, { title: 'not' })).toBeUndefined();
});

it('reads the types of MongoDB like a relation', () => {
  const args = { where: { home: { is: { street: title } } } };
  expect(found(args, { street: title })).toMatchObject({ unsure: false });
});

it('takes what is written for no filter', () => {
  const data = {
    name: { set: 'ada' },
    age: { increment: 1 },
    posts: { create: [{ title: 'not' }] },
  };
  expect(prismaCallOperators({ data }, 'User', models)).toEqual([]);
  expect(prismaCallOperators({ data: [{ name: 'a' }] }, 'User', models)).toEqual([]);
});

it('ends on arguments that hold themselves', () => {
  const posts: Record<string, unknown> = {};
  const author: Record<string, unknown> = { include: { posts } };
  posts.include = { author };
  expect(prismaCallOperators({ include: { posts } }, 'User', models)).toEqual([]);
});
