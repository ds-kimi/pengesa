import { readAuthor } from '../blog/authors.ts';
import { site } from '../site.ts';
import type { SitePage } from './pages.ts';
import { sharePath } from './share/size.ts';

type Thing = Record<string, unknown>;

const maker = { '@type': 'Person', ...site.author };
const license = 'https://www.apache.org/licenses/LICENSE-2.0';

function home({ description }: SitePage): Thing {
  const code = {
    '@type': 'SoftwareSourceCode',
    name: site.name,
    description,
    url: site.url,
    codeRepository: site.repository,
    programmingLanguage: 'TypeScript',
    runtimePlatform: 'Node.js',
    license,
    author: maker,
  };
  const web = { '@type': 'WebSite', name: site.name, url: site.url, inLanguage: 'en' };
  return { '@graph': [web, code] };
}

/** What every text has, whoever wrote it. */
function text({ path, title, description, changed }: SitePage): Thing {
  return {
    headline: title,
    description,
    ...(changed ? { dateModified: changed } : {}),
    image: site.url + sharePath(path),
    mainEntityOfPage: site.url + path,
    inLanguage: 'en',
  };
}

/** Only what the page shows. A list has nothing to add to its breadcrumbs. */
export function structuredData(page: SitePage): Thing | undefined {
  if (page.path === '/') return home(page);
  if (page.doc) return { '@type': 'TechArticle', ...text(page), author: maker };
  if (!page.post) return undefined;
  const { author, date, tags } = page.post;
  const { name, github } = readAuthor(author);
  return {
    '@type': 'BlogPosting',
    ...text(page),
    ...(date ? { datePublished: date } : {}),
    keywords: tags,
    license: 'https://creativecommons.org/licenses/by/4.0/',
    author: { '@type': 'Person', name, url: `https://github.com/${github}` },
  };
}
