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
  const { toks, parent } = source;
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
    if (v === 'module' || v === 'exports') {
      const found = assigned(source, i);
      if (found) add(found.name, `exports.${found.name}`, found.init);
    } else if (
      v === 'export' &&
      parent[i] === -1 &&
      /^(const|let|var)$/.test(toks[i + 1]?.v ?? '')
    ) {
      for (const [name, list] of decls) {
        const own = list.some((d) => !d.scope && declaredBy(source, d, i));
        if (own) links.exports.set(name, { local: name });
      }
    }
  });
}

/** True when the statement at `i` is the one that declares `decl`. */
function declaredBy({ toks }: Source, decl: Decl, i: number): boolean {
  if (decl.kind !== 'value' || decl.from < i) return false;
  for (let j = decl.from - 1; j > i; j--) {
    if (toks[j]?.first && /^(export|const|let|var|function|class)$/.test(toks[j]?.v ?? ''))
      return false;
  }
  return true;
}
