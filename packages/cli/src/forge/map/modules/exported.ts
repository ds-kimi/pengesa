import type { Decl } from '../read/declare.ts';
import { expressionEnd } from '../read/expression.ts';
import type { Source } from '../read/lex/tokens.ts';
import { membersOf } from '../read/members.ts';
import type { Links } from './imports.ts';

/** A value that only an export names, as a declaration of that name. */
function valueAt(source: Source, name: string, init: number): Decl {
  const to = expressionEnd(source, init);
  const members = source.toks[init]?.v === '{' ? membersOf(source, init) : new Map();
  return { name, kind: 'value', from: init, to, init, members };
}

/** The name given by `exports.x =`, `module.exports.x =` or `module.exports =` at `i`, and where its value starts. */
function assigned({ toks }: Source, i: number): { name: string; init: number } | undefined {
  // TypeScript's `export = router`.
  if (toks[i]?.v === 'export')
    return toks[i + 1]?.v === '=' ? { name: 'default', init: i + 2 } : undefined;
  const words = toks.slice(i, i + 6).map((tok) => tok.v);
  const at = words[0] === 'module' && words[1] === '.' && words[2] === 'exports' ? 3 : 1;
  if (at === 1 && words[0] !== 'exports') return undefined;
  if (at === 3 && words[3] === '=' && words[4] !== '=') return { name: 'default', init: i + 4 };
  if (words[at] === '.' && words[at + 2] === '=' && words[at + 3] !== '=')
    return { name: words[at + 1] as string, init: i + at + 3 };
  return undefined;
}

/**
 * Adds the exports that are values: `export const`, `export default
 * <value>`, `module.exports` and `exports.name`.
 */
export function addExportedValues(source: Source, decls: Map<string, Decl[]>, links: Links): void {
  const { toks } = source;
  const add = (name: string, key: string, init: number) => {
    decls.set(key, [valueAt(source, key, init)]);
    links.exports.set(name, { local: key });
  };
  if (links.exports.get('default')) {
    const i = toks.findIndex((tok, at) => tok.v === 'default' && toks[at - 1]?.v === 'export');
    const local = links.exports.get('default');
    if (local && 'local' in local && local.local === 'export default')
      add('default', 'export default', i + 1);
  }
  toks.forEach(({ k, v }, i) => {
    if (k !== 'w' || toks[i - 1]?.v === '.') return;
    if (v === 'module' || v === 'exports' || v === 'export') {
      const found = assigned(source, i);
      if (found) add(found.name, `exports.${found.name}`, found.init);
    }
  });
  for (const [name, list] of decls)
    if (list.some((decl) => isExported(source, decl))) links.exports.set(name, { local: name });
}

/** True for `decl` of an `export const a = 1, b = 2`: the statement is read backwards to its start. */
function isExported({ toks, match, parent }: Source, { name, kind, scope, from }: Decl): boolean {
  if (kind !== 'value' || scope || /[. ]/.test(name)) return false;
  for (let i = from - 1; i >= 0; i--) {
    const v = toks[i]?.v ?? '';
    if (/^(const|let|var)$/.test(v) && toks[i - 1]?.v === 'export') return parent[i] === -1;
    if (v === ';' && toks[i]?.k === 'p') return false;
    if (toks[i]?.first && /^(const|let|var|function|class)$/.test(v)) return false;
    const partner = match[i] as number;
    if (partner >= 0 && partner < i) i = partner;
  }
  return false;
}
