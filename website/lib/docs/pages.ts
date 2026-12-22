import groups from '../../content/docs-nav.json' with { type: 'json' };

export interface DocPage {
  /** From the root of the repository. */
  file: string;
  /** Only this section of the file, by the address of its heading. */
  section?: string;
  path: string;
  label: string;
  /** What the page answers, in one sentence. */
  description: string;
}

export interface DocGroup {
  title: string;
  pages: DocPage[];
}

export const docGroups: DocGroup[] = groups;

/** In reading order. */
export const docPages: DocPage[] = docGroups.flatMap((group) => group.pages);

export function pageAt(path: string): DocPage | undefined {
  return docPages.find((page) => page.path === path);
}

/** The documentation pages above this one, from the top. */
export function parentsOf(page: DocPage): DocPage[] {
  return docPages
    .filter((other) => page.path.startsWith(`${other.path}/`))
    .toSorted((a, b) => a.path.length - b.path.length);
}

export function neighboursOf(page: DocPage): Record<'previous' | 'next', DocPage | undefined> {
  const at = docPages.indexOf(page);
  return { previous: docPages[at - 1], next: docPages[at + 1] };
}
