import { dirname, join } from 'node:path';
import { read } from './docs.ts';

function sourceOf(spec: string, from: string): string {
  const own = /^@pengesa\/([^/]+)(\/.*)?$/.exec(spec);
  if (!own) return join(dirname(from), spec);
  const folder = `packages/${own[1]}`;
  const { exports } = JSON.parse(read(`${folder}/package.json`)) as {
    exports: Record<string, string>;
  };
  return join(folder, exports[`.${own[2] ?? ''}`] as string);
}

/** Every name, types included, that the source file `path` exports. */
export function exportsOf(path: string): string[] {
  const code = read(path).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  const all = [...code.matchAll(/^export \* from '([^']+)'/gm)].flatMap((m) =>
    exportsOf(sourceOf(m[1] as string, path)),
  );
  const listed = [...code.matchAll(/^export (?:type )?\{([^}]*)\}/gm)].flatMap((m) =>
    (m[1] as string).split(',').map((name) => name.trim().replace(/^type |^.* as /g, '')),
  );
  const declared = [
    ...code.matchAll(/^export (?:async )?(?:const|function|class|interface|type) (\w+)/gm),
  ].map((m) => m[1] as string);
  return [...new Set([...all, ...listed.filter(Boolean), ...declared])];
}
