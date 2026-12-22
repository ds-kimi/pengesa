/** The one place that knows the address: the domain is not live yet and may change. */
export const site = {
  url: 'https://pengesa.dev',
  name: 'pengesa',
  title: 'pengesa: security inside your Node app',
  description:
    'pengesa runs inside a Node web app and stops attacks at the dangerous call: the query, the command, the file, the connection.',
  repository: 'https://github.com/ds-kimi/pengesa',
  author: { name: 'Kimi Kuc', url: 'https://github.com/ds-kimi' },
} as const;

/** A file of the repository, for somebody who wants to check what the site says. */
export function fileOnGitHub(path: string): string {
  return `${site.repository}/blob/main/${path}`;
}

/** The form of GitHub to propose a change to a file. */
export function editOnGitHub(path: string): string {
  return `${site.repository}/edit/main/${path}`;
}
