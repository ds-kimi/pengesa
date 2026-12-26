import { htmlEntityDecode } from '../../../../decode/entities.ts';

const DECLARED = /<!ENTITY\s+([^\s"'>]+)\s+(?:"([^"]*)"|'([^']*)')/g;
/** What one text may grow by, so entities made of entities cannot fill the memory. */
const MAX_EXPANDED = 65_536;
/** What all texts of a document may grow by: 70 kB with one long entity named 900 times is 50 MB of values. */
const MAX_GROWTH = 4 * MAX_EXPANDED;
/** What short texts may grow by after that, each and in all, so that padding in front does not hide one. */
const LEAST = 1_024;
const MAX_SPARE = 1_024 * LEAST;

export interface Entities {
  declared: ReadonlyMap<string, string>;
  /** Characters the texts that are left may still grow by. */
  left: number;
  /** The same for short ones, once `left` is used up. */
  spare: number;
  /** True once a reference was left as it is, for want of room. */
  cut?: true;
}

/** The entities a document declares for itself, by name. */
export function declaredEntities(body: string): Entities {
  const out = new Map<string, string>();
  if (!body.includes('<!ENTITY')) return { declared: out, left: 0, spare: 0 };
  for (const [, name, double, single] of body.matchAll(DECLARED))
    if (!out.has(name as string)) out.set(name as string, double ?? single ?? '');
  return { declared: out, left: MAX_GROWTH, spare: MAX_SPARE };
}

/** Text with the references in it resolved, as an XML parser hands it over. */
export function resolveEntities(text: string, entities: Entities): string {
  const { declared } = entities;
  const from = entities.left >= LEAST ? 'left' : 'spare';
  const most = text.length + Math.min(from === 'left' ? MAX_EXPANDED : LEAST, entities[from]);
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
  entities[from] -= Math.max(0, out.length - text.length);
  return htmlEntityDecode(out);
}
