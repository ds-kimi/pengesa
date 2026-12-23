import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { isPlausible, nameInApp } from '../../src/sinks/place/file.ts';
import { isLibrary, isOwn, isPengesa } from '../../src/sinks/place/whose.ts';

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pengesa-file-')));
const file = join(dir, 'db.ts');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('whose code a file is', () => {
  it('tells dependencies and what a bundler adds', () => {
    expect(isLibrary('/app/node_modules/pg/lib/client.js')).toBe(true);
    expect(isLibrary('C:\\app\\node_modules\\pg\\lib\\client.js')).toBe(true);
    expect(isLibrary('turbopack:///[turbopack]/shared/runtime/runtime-utils.ts')).toBe(true);
    expect(isLibrary('/app/lib/node_modules.ts')).toBe(false);
  });

  it('tells the files of pengesa, built or in its repository', () => {
    const built = '/repo/packages/pengesa/dist/node-1.js';
    expect(isOwn('/repo/packages/pengesa/dist/index.js', built)).toBe(true);
    expect(isOwn('/repo/packages/pengesa/test/a.js', built)).toBe(false);
    const source = '/repo/packages/node/src/sinks/place/stack.ts';
    expect(isOwn('/repo/packages/core/src/events/event.ts', source)).toBe(true);
    expect(isOwn('/repo/packages/node/test/a.ts', source)).toBe(false);
    expect(isOwn('/repo/examples/demo/lib/a.ts', source)).toBe(false);
  });

  it('knows pengesa where it is a file of its own', () => {
    expect(isPengesa('/app/node_modules/pengesa/dist/node-1.js')).toBe(true);
    expect(isPengesa('C:\\work\\pengesa\\dist\\node-1.js')).toBe(true);
    expect(isPengesa('/repo/packages/node/src/sinks/place/stack.ts')).toBe(true);
    expect(isPengesa('/app/dist/server.js')).toBe(false);
  });

  it('names a file from the root of the app only', () => {
    expect(nameInApp(join(process.cwd(), 'lib', 'db.ts'))).toBe('lib/db.ts');
    expect(nameInApp(file)).toBeUndefined();
    expect(nameInApp(`${process.cwd()}-other/db.ts`)).toBeUndefined();
  });
});

describe('a place that can be a call', () => {
  const at = (line: number, column: number, content?: string) =>
    isPlausible({ file, line, column, content });

  it('starts a word of the file', () => {
    writeFileSync(file, '\nconst a = await db.query(text);\n');
    expect(at(2, 20)).toBe(true);
    expect(at(2, 17)).toBe(true);
    expect(at(2, 21)).toBe(false);
    expect(at(2, 16)).toBe(false);
    expect(at(1, 1)).toBe(false);
    expect(at(9, 1)).toBe(false);
  });

  it('is in what was built, not in what the file became', () => {
    expect(at(1, 1, 'query(text)')).toBe(true);
  });

  it('is on no line that only a program writes', () => {
    expect(at(1, 1, `query(text);${'a();'.repeat(300)}`)).toBe(false);
  });

  it('is in a file that can be read', () => {
    expect(isPlausible({ file: join(dir, 'gone.ts'), line: 1, column: 1 })).toBe(false);
  });
});
