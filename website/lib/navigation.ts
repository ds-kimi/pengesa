import { site } from './site.ts';

export interface NavigationItem {
  href: string;
  label: string;
}

export const headerPages: NavigationItem[] = [
  { href: '/playground', label: 'Playground' },
  { href: '/docs', label: 'Docs' },
  { href: '/blog', label: 'Blog' },
];

export const footerPages: NavigationItem[] = [
  ...headerPages,
  { href: '/features', label: 'Features' },
  { href: '/docs/rules', label: 'Rules' },
  { href: '/cve', label: 'Known vulnerabilities' },
  { href: '/changelog', label: 'Changelog' },
  { href: '/contributors', label: 'Contributors' },
];

export const projectPages: NavigationItem[] = [
  { href: site.repository, label: 'Code on GitHub' },
  { href: `${site.repository}/issues`, label: 'Report a bug' },
  { href: `${site.repository}/security/policy`, label: 'Report a vulnerability' },
  { href: 'https://www.npmjs.com/package/pengesa', label: 'Package on npm' },
];
