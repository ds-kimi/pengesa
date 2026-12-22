import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { hookMongodb } from '../src/sinks/db/mongodb/classes.ts';
import { hookMysql2 } from '../src/sinks/db/mysql2/classes.ts';
import { isPatched } from '../src/sinks/patched.ts';

// Mongoose pins its own `mongodb`. An application that also installs the
// driver has two copies, and every query of its models goes through the other.

const roots: string[] = [];
const MONGO = `
class Collection { find() {} }
class Db {}
class MongoClient {}
module.exports = { Collection, Db, MongoClient };
`;
const MYSQL2 = `
class Connection { query() {} execute() {} prepare() {} }
module.exports = { Connection };
`;

function appRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'pengesa-orm-'));
  roots.push(root);
  writeFileSync(join(root, 'package.json'), '{"name":"app"}');
  return root;
}

function add(modules: string, name: string, source = ''): string {
  const dir = join(modules, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.js'), source);
  return dir;
}

type Driver = Record<string, { prototype: Record<string, unknown> }>;
const load = (dir: string) => createRequire(join(dir, 'index.js'))('./index.js') as Driver;
const hooked = (dir: string, name: string, method: string) =>
  isPatched(load(dir)[name]?.prototype[method]);

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

it('hooks the copy nested in Mongoose and the one of the application', () => {
  const root = appRoot();
  const modules = join(root, 'node_modules');
  const own = add(modules, 'mongodb', MONGO);
  const nested = add(join(add(modules, 'mongoose'), 'node_modules'), 'mongodb', MONGO);
  hookMongodb(root);
  expect([own, nested].map((dir) => hooked(dir, 'Collection', 'find'))).toEqual([true, true]);
});

it('hooks the copy beside Mongoose in a store the application does not hold', () => {
  const root = appRoot();
  const store = join(appRoot(), 'node_modules', '.pnpm', 'mongoose@9', 'node_modules');
  const mongoose = add(store, 'mongoose');
  const driver = add(store, 'mongodb', MONGO);
  mkdirSync(join(root, 'node_modules'));
  symlinkSync(mongoose, join(root, 'node_modules', 'mongoose'), 'junction');
  hookMongodb(root);
  expect(hooked(driver, 'Collection', 'find')).toBe(true);
});

it('hooks a nested copy of another driver, under a scope too', () => {
  const root = appRoot();
  const orm = add(join(root, 'node_modules', '@acme'), 'orm');
  const nested = add(join(orm, 'node_modules'), 'mysql2', MYSQL2);
  hookMysql2(root);
  expect(hooked(nested, 'Connection', 'execute')).toBe(true);
});
