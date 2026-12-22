import { pageAt, whereIs } from '../docs/pages.ts';
import { site } from '../site.ts';
import { allFeatures } from './read.ts';

/** The released features as Markdown, with addresses that start with `origin`. */
export function featureList(origin = ''): string {
  return allFeatures
    .filter(({ since }) => since !== 'next')
    .map(({ name, text, since, guide }) => {
      const [file = '', heading] = guide.split('#');
      const path = whereIs(file);
      const address = `${pageAt(path) ? origin : ''}${path}${heading ? `#${heading}` : ''}`;
      return `- **[${name}](${address})**, since ${since}. ${text}`;
    })
    .join('\n');
}

export const featuresMarkdown = (): string => `# Features\n\n${featureList(site.url)}\n`;
