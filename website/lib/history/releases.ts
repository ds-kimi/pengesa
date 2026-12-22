import { site } from '../site.ts';
import { git, versionTags } from './git.ts';

export interface Release {
  version: string;
  /** The day of its commit, as `2026-12-20`. */
  date: string;
  /** Markdown, as the author of the release wrote it. */
  notes: string;
  address: string;
}

function releaseOf(tag: string): Release {
  const [date = '', , ...message] = git('log', '-1', '--format=%cs%n%B', tag).split('\n');
  // The last lines of a message name who helped, with their addresses.
  const notes = message.join('\n').replace(/\n(?:[A-Z][\w-]+: .*(?:\n|$))+\s*$/, '');
  const address = `${site.repository}/releases/tag/${tag}`;
  return { version: tag.slice(1), date, notes: notes.trim(), address };
}

/** The released versions, newest first, each with the text of its release commit. */
export function readReleases(): Release[] {
  return versionTags().map(releaseOf).reverse();
}

export function changelogMarkdown(releases: Release[]): string {
  const parts = releases.map(({ version, date, notes }) => `## ${version}\n\n${date}\n\n${notes}`);
  return `# Changelog\n\n${parts.join('\n\n')}\n`;
}
