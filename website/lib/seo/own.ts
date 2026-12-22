import { readAuthors } from '../blog/authors.ts';
import { newestPersonDay } from '../history/people.ts';
import { readReleases } from '../history/releases.ts';
import { site } from '../site.ts';
import { filesChanged } from './dates.ts';
import type { SitePage } from './pages.ts';

const HOME = [
  'website/content/home.ts',
  ...['evidence', 'forge', 'hero', 'ordinary', 'start'].map(
    (name) => `website/components/home/${name}.tsx`,
  ),
];
const PLAYGROUND = [
  'website/app/playground/page.tsx',
  'website/lib/check/examples.ts',
  'website/lib/check/words.ts',
];

function peopleChanged(): string | undefined {
  const authors = readAuthors().map(({ github }) => `website/content/authors/${github}.json`);
  const text = filesChanged(['website/app/contributors/page.tsx', ...authors]);
  return [text ?? '', newestPersonDay() ?? ''].toSorted().at(-1) || undefined;
}

/** The pages that are neither a document nor of the blog, the home page first. */
export function ownPages(): SitePage[] {
  return [
    {
      path: '/',
      title: site.title,
      description: site.description,
      changed: filesChanged(HOME),
    },
    {
      path: '/playground',
      title: 'SQL injection playground, in your browser',
      description:
        'Type a value, see the SQL query it makes on Postgres, MySQL or SQLite, and see where it stops being a value.',
      changed: filesChanged(PLAYGROUND),
    },
    ...aboutProject(),
  ];
}

function aboutProject(): SitePage[] {
  return [
    {
      path: '/features',
      title: 'Features: what pengesa does, one by one',
      description:
        'Each thing that pengesa does in a Node app, in one sentence, with the version it came in and the guide to set it up.',
      changed: filesChanged(['docs/features.json', 'website/lib/features/list.ts']),
    },
    {
      path: '/changelog',
      title: 'Changelog: every released version',
      description:
        'What changed in each released version of pengesa, newest first, as written in its release commit.',
      changed: readReleases()[0]?.date,
    },
    {
      path: '/contributors',
      title: 'Contributors, and how to join them',
      description:
        'The people who wrote the code, the documentation and the articles of pengesa, and how to join them.',
      changed: peopleChanged(),
    },
  ];
}
