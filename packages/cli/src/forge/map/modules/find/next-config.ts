import { readText } from './walk/walk.ts';

const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));

/** The text of the config at `path`: empty when it may not be read. */
function textOf(root: string, path: string): string {
  try {
    return readText(root, path);
  } catch {
    return '';
  }
}

export interface NextConfigs {
  /** Folders with a `next.config`. */
  nextRoots: string[];
  /** Those whose config names `pageExtensions`: `users.page.tsx` answers `/users`. */
  longEndings: string[];
  /** The configs that give addresses no file has. */
  moreAddresses: string[];
}

/** What the map takes from every `next.config`, which it reads and does not run. */
export function readConfigs(root: string, paths: readonly string[]): NextConfigs {
  const texts = paths.map((path) => ({ path, text: textOf(root, path) }));
  const naming = (word: RegExp) => texts.flatMap(({ path, text }) => (word.test(text) ? path : []));
  return {
    nextRoots: paths.map(folderOf),
    longEndings: naming(/pageExtensions/).map(folderOf),
    moreAddresses: naming(/\b(?:basePath|rewrites|i18n)\b/),
  };
}
