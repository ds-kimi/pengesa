import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

/** The light colour behind a name of `styles/tokens.css`, or the kit's own. */
export function colourOf(name: string, kit?: string): string {
  const own = kit ? read(`components/blog/kits/${kit}.css`) : '';
  const rule = new RegExp(`--${name}: ([^;]+);`);
  const files = [own, read('components/blog/kits/kits.css'), read('styles/tokens.css')];
  const value = files.map((css) => css.match(rule)?.[1]).find(Boolean) ?? '';
  const other = value.match(/^var\(--([\w-]+)\)$/)?.[1];
  if (other) return colourOf(other, kit);
  const [light] = value.match(/#[0-9a-f]{6}/) ?? [];
  if (!light) throw new Error(`--${name} has no colour for ${kit ?? 'the site'}`);
  return light;
}

/** The rules of the covers with their variables filled in: nothing else reads CSS here. */
export function coverStyles(kit: string): Map<string, string> {
  const css = read('components/blog/kits/covers/cover.module.css');
  const styles = new Map<string, string>();
  for (const [, names = '', rules = ''] of css.matchAll(/^([.\w,\s]+)\{([^}]*)\}/gm)) {
    const filled = rules.replace(/var\(--([\w-]+)\)/g, (_, name) => colourOf(name, kit));
    for (const [, name = ''] of names.matchAll(/\.(\w+)/g)) {
      styles.set(name, `${styles.get(name) ?? ''}${filled.replace(/\s+/g, ' ')}`);
    }
  }
  return styles;
}
