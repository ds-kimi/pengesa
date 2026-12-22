import { type DocGroup, type DocPage, docGroups, docPages } from './pages.ts';

/** The groups to list beside a page. */
export function groupsBeside({ path }: DocPage): DocGroup[] {
  return docGroups.filter(({ under }) => !under || `${path}/`.startsWith(`${under}/`));
}

/** The documentation pages above this one, from the top. */
export function parentsOf(page: DocPage): DocPage[] {
  return docPages
    .filter((other) => page.path.startsWith(`${other.path}/`))
    .toSorted((a, b) => a.path.length - b.path.length);
}

export function neighboursOf(page: DocPage): Record<'previous' | 'next', DocPage | undefined> {
  const group = docGroups.find(({ pages }) => pages.includes(page));
  // A group that is shown on its own is also read on its own.
  const series = group?.under
    ? group.pages
    : docGroups.filter(({ under }) => !under).flatMap(({ pages }) => pages);
  const at = series.indexOf(page);
  return { previous: series[at - 1], next: series[at + 1] };
}
