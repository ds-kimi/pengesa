import { evaluate } from '@mdx-js/mdx';
import * as runtime from 'react/jsx-runtime';

export { readReleases } from '../../lib/history/releases.ts';

/** The text of a release commit is Markdown: lists and paragraphs. */
export async function renderNotes(notes: string) {
  const { default: Notes } = await evaluate(notes, { ...runtime, format: 'md' });
  return <Notes />;
}
