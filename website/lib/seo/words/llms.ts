import { pageMarkdown } from '../../docs/markdown.ts';
import { docGroups, docPages, whereIs } from '../../docs/pages.ts';
import { site } from '../../site.ts';
import { markdownPath } from '../metadata.ts';
import { type SitePage, sitePages } from '../pages.ts';

const address = (path: string) => site.url + markdownPath(path);

const line = ({ path, title, description }: SitePage) =>
  `- [${title}](${address(path)}): ${description}`;

function section(title: string, pages: SitePage[]): string {
  return pages.length ? `## ${title}\n\n${pages.map(line).join('\n')}` : '';
}

const top = `# ${site.name}

> ${site.description} Open source under Apache-2.0, with no account, no telemetry and no dependency.

Every page of this site is also Markdown: add \`.md\` to its address (\`/index.md\` for the home page). The whole documentation in one file is ${site.url}/llms-full.txt.

- Install: \`npm install pengesa\`, then \`npx pengesa init\`. It starts in monitor mode and blocks nothing until told to.
- For a coding agent: \`npx pengesa skills --yes\` writes the skills into the app, and ${address(whereIs('docs/guides/skills.md'))} says what each one does.
- Code: ${site.repository}`;

/** What an agent reads first: how to read the rest, then every page with one sentence. */
export function llmsText(): string {
  const pages = sitePages().filter(({ hidden }) => !hidden);
  const groups = docGroups.map((group) =>
    section(
      group.title,
      pages.filter(({ doc }) => doc && group.pages.includes(doc)),
    ),
  );
  const posts = pages.filter(({ post }) => post);
  const others = pages.filter(({ doc, post }) => !doc && !post);
  const parts = [top, ...groups, section('Articles', posts), section('The site', others)];
  return `${parts.filter(Boolean).join('\n\n')}\n`;
}

/** The documentation from the first page to the last. */
export function llmsFullText(): string {
  const texts = docPages.map((page) => `Source: ${site.url}${page.path}\n\n${pageMarkdown(page)}`);
  return `${top}\n\n---\n\n${texts.join('\n---\n\n')}`;
}
