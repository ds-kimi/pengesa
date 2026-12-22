import { htmlEntityDecode } from '../../../../decode/entities.ts';

const DECLARED = /<!ENTITY\s+([^\s"'>]+)\s+(?:"([^"]*)"|'([^']*)')/g;
/** Text stops growing here, so entities made of entities cannot fill the memory. */
const MAX_EXPANDED = 65_536;

export type Entities = ReadonlyMap<string, string>;

/** The entities a document declares for itself, by name. */
export function declaredEntities(body: string): Entities {
  const out = new Map<string, string>();
  if (!body.includes('<!ENTITY')) return out;
  for (const [, name, double, single] of body.matchAll(DECLARED))
    if (!out.has(name as string)) out.set(name as string, double ?? single ?? '');
  return out;
}

/** Text with the references in it resolved, as an XML parser hands it over. */
export function resolveEntities(text: string, declared: Entities): string {
  let out = text;
  for (let round = 0; declared.size && round < 4 && out.length < MAX_EXPANDED; round++) {
    let size = out.length;
    out = out.replace(/&([^\s&;<#]+);/g, (all, name: string) => {
      const value = declared.get(name) ?? all;
      size += value.length;
      return size > MAX_EXPANDED ? all : value;
    });
  }
  return htmlEntityDecode(out);
}
