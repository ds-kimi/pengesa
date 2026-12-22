import { dirname, posix } from 'node:path';
import { type Read, readFile } from '../list.ts';

const TYPE = /^type /;

function sourceOf(spec: string, from: string, read: Read): string {
  const own = /^@pengesa\/([^/]+)(\/.*)?$/.exec(spec);
  if (!own) return posix.join(dirname(from), spec);
  const folder = `packages/${own[1]}`;
  const { exports } = JSON.parse(read(`${folder}/package.json`)) as {
    exports: Record<string, string>;
  };
  return posix.join(folder, exports[`.${own[2] ?? ''}`] as string);
}

/** What the source file `path` exports, a type with `type ` in front of its name. */
function marked(path: string, read: Read): string[] {
  const code = read(path).replace(/\/\*[\s\S]*?\*\/|^[ \t]*\/\/.*$/gm, '');
  const all = [...code.matchAll(/^export \* from '([^']+)'/gm)].flatMap((m) =>
    marked(sourceOf(m[1] as string, path, read), read),
  );
  const listed = [...code.matchAll(/^export (type )?\{([^}]*)\}/gm)].flatMap(([, type, names]) =>
    (names as string)
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean)
      .map(
        (name) => `${type || TYPE.test(name) ? 'type ' : ''}${name.replace(/^type |^.* as /g, '')}`,
      ),
  );
  const values = /^export (?:async )?(?:const|function|class) (\w+)/gm;
  const types = /^export (?:interface|type) (\w+)/gm;
  return [
    ...[...all, ...listed],
    ...[...code.matchAll(values)].map((m) => m[1] as string),
    ...[...code.matchAll(types)].map((m) => `type ${m[1]}`),
  ];
}

/** Every name, types included, that the source file `path` exports. */
export function exportsOf(path: string, read: Read = readFile): string[] {
  return [...new Set(marked(path, read).map((name) => name.replace(TYPE, '')))];
}

/** The same without the types: a type says how to use something that is listed already. */
export function valuesOf(path: string, read: Read = readFile): string[] {
  return [...new Set(marked(path, read).filter((name) => !TYPE.test(name)))];
}
