import { htmlEntityDecode } from '../../../../decode/entities.ts';

const DECLARED = /<!ENTITY\s+([^\s"'>]+)\s+(?:"([^"]*)"|'([^']*)')/g;
/** What one text may grow by, so entities made of entities cannot fill the memory. */
const MAX_EXPANDED = 65_536;
/** What all texts of a document may grow by: 70 kB with one long entity named 900 times is 50 MB of values. */
const MAX_GROWTH = 4 * MAX_EXPANDED;
/** What each text may grow by all the same, so that padding in front does not hide a short one. */
const LEAST = 1_024;

export interface Entities {
  declared: ReadonlyMap<string, string>;
  /** Characters the texts that are left may still grow by. */
  left: number;
  /** True once a reference was left as it is, for want of room. */
  cut?: true;
}

/** The entities a document declares for itself, by name. */
export function declaredEntities(body: string): Entities {
  const out = new Map<string, string>();
  if (!body.includes('<!ENTITY')) return { declared: out, left: 0 };
  for (const [, name, double, single] of body.matchAll(DECLARED))
    if (!out.has(name as string)) out.set(name as string, double ?? single ?? '');
  return { declared: out, left: MAX_GROWTH };
}

/** Text with the references in it resolved, as an XML parser hands it over. */
export function resolveEntities(text: string, entities: Entities): string {
  const { declared } = entities;
  const most = text.length + Math.max(LEAST, Math.min(MAX_EXPANDED, entities.left));
  let out = text;
  for (let round = 0; declared.size && round < 4 && out.length <= most; round++) {
    let size = out.length;
    out = out.replace(/&([^\s&;<#]+);/g, (all, name: string) => {
      const value = declared.get(name) ?? all;
      const next = size + value.length - all.length;
      if (next > most) {
        entities.cut = true;
        return all;
      }
      size = next;
      return value;
    });
  }
  entities.left -= Math.max(0, out.length - text.length);
  return htmlEntityDecode(out);
}
