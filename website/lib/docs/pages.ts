import groups from '../../content/docs-nav.json' with { type: 'json' };
import { fileOnGitHub } from '../site.ts';

export interface DocPage {
  /** From the root of the repository. */
  file: string;
  /** Only this section of the file, by the address of its heading. */
  section?: string;
  path: string;
  label: string;
  /** For the results of a search engine and the tab: the words people look for. */
  title: string;
  /** What the page answers, in one sentence. */
  description: string;
}

export interface DocGroup {
  title: string;
  /** Listed beside the text only at this address and below it. */
  under?: string;
  pages: DocPage[];
}

export const docGroups: DocGroup[] = groups;

/** In reading order. */
export const docPages: DocPage[] = docGroups.flatMap((group) => group.pages);

export function pageAt(path: string): DocPage | undefined {
  return docPages.find((page) => page.path === path);
}

/** The rest of the address of each page at `root` or below it, in parts. */
export function slugsUnder(root: string): string[][] {
  return docPages
    .filter(({ path }) => `${path}/`.startsWith(`${root}/`))
    .map(({ path }) =>
      path
        .slice(root.length + 1)
        .split('/')
        .filter(Boolean),
    );
}

/** Where a document of the repository is read: here when it is published, else on GitHub. */
export function whereIs(file: string): string {
  return docPages.find((page) => page.file === file && !page.section)?.path ?? fileOnGitHub(file);
}
