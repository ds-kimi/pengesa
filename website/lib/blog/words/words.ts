import { answer } from '../../check/answer.ts';
import type { Dialect, Way } from '../../check/types.ts';
import { site } from '../../site.ts';
import type { Given } from '../blocks/value.ts';
import { chartOf } from '../media/chart.ts';
import { type SliderResult, sliderRows } from './slider.ts';

/** What stands before and after the text of a block, `{name}` being one of its attributes. */
const AROUND: Record<string, [before: string, after?: string]> = {
  Summary: ['**{title}**\n\n'],
  Note: ['**{title}:** '],
  Callout: ['**{title}:** '],
  Quote: ['> ', '\n>\n> {by}'],
  Term: ['', ' ({means})'],
  Change: ['*{about}*\n\n'],
  Side: ['**{title}**\n\n', '\n'],
  Tabs: ['*{about}*\n\n'],
  Tab: ['**{title}**\n\n', '\n'],
  Quiz: ['**{question}**\n\n'],
  Option: ['- ', ' ({verdict}: {why})'],
  Checklist: ['**{title}**\n\n'],
  Task: ['- [ ] '],
  Figure: ['', '\n\n*{caption}*{points}'],
};
const TITLES: Given = { Summary: 'In short', Note: 'Note', Callout: 'Note' };

function table(heads: string[], rows: string[][]): string {
  const lines = [heads, heads.map(() => '---'), ...rows];
  return lines.map((cells) => `| ${cells.join(' | ')} |`).join('\n');
}

function points(given: Given): string {
  const all = (given.points ?? []) as { text: string }[];
  return all.map(({ text }, at) => `${at ? '' : '\n'}\n${at + 1}. ${text}`).join('');
}

/** The text around what a block holds, for who reads the post as Markdown. */
export function wordsAround(name: string, given: Given): [string, string] {
  const [before = '', after = ''] = AROUND[name] ?? [];
  const verdict = given.right ? 'right' : 'wrong';
  const all: Given = { title: TITLES[name], ...given, verdict, points: points(given) };
  const fill = (text: string) => text.replace(/\{(\w+)\}/g, (_, key) => String(all[key]));
  return [fill(before), fill(after)];
}

/** The text of a block that holds none: its data as a table, or its answer. */
export function wordsOf(name: string, given: Given, slug: string): string {
  if (name === 'Chart') {
    const { title, counts, rows, source } = chartOf({ slug }, String(given.file));
    const cells = rows.map((row) => [row.name, row.value.toLocaleString('en')]);
    return `**${title}**\n\n${table(['', counts], cells)}\n\nSource: [${source.name}](${new URL(source.url, site.url)})`;
  }
  if (name === 'Slider') {
    const results = given.results as SliderResult[];
    const heads = [String(given.label), ...results.map((result) => result.name)];
    const { min, start, max } = given as Record<'min' | 'start' | 'max', number>;
    return table(heads, sliderRows([min, start, max], results));
  }
  const { value, way = 'pasted', dialect = 'postgres' } = given;
  const setting = { way: way as Way, dialect: dialect as Dialect };
  const { headline, detail } = answer(String(value), setting);
  return `*Figure: the SQL check of pengesa on \`${value}\`. ${headline}. ${detail}*`;
}
