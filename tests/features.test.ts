import { describe, expect, it } from 'vitest';
import { addedProblems } from '../scripts/features/checks/added.ts';
import { changesetProblems } from '../scripts/features/checks/changesets.ts';
import { claimProblems } from '../scripts/features/checks/claims.ts';
import { exampleProblems } from '../scripts/features/checks/examples/readme.ts';
import { listProblems } from '../scripts/features/checks/parts.ts';
import { features, type Read, readFile } from '../scripts/features/list.ts';
import { figure } from '../scripts/features/marks/figures.ts';
import { markProblems, synced } from '../scripts/features/marks/pages.ts';
import { byHand, fill } from '../scripts/features/marks/syntax.ts';
import { problems } from '../scripts/features/problems.ts';

/** The repository, with one file changed. */
const having =
  (file: string, from: string, to: string): Read =>
  (path) => {
    const text = readFile(path);
    if (path !== file) return text;
    expect(text).toContain(from);
    return text.replace(from, to);
  };

describe('the README and the website', () => {
  it('tell what is in the code: pnpm docs:check', async () => {
    expect(await problems()).toEqual([]);
  }, 60_000);
});

describe('pnpm docs:check', () => {
  const LIST = 'docs/features.json';

  it.each([
    [
      'packages/cli/src/help.ts',
      '  replay  ',
      '  rewind  ',
      'rewind is in the code and in no feature',
    ],
    [
      'packages/core/src/config/types.ts',
      '{ block?:',
      '{ calm?: string; block?:',
      'waves.calm is in',
    ],
    [LIST, '"wave.scan"', '"wave.gone"', 'names wave.gone in "rules", which is not in the code'],
    [LIST, 'guides/koa.md', 'guides/none.md', '"koa" has no guide'],
    [LIST, 'guides/koa.md', 'roadmap.md#none', 'has no heading #none'],
    [LIST, 'guides/koa.md', 'press.md', 'is not on the website'],
    [LIST, '"since": "0.4.0"', '"since": "9.0.0"', 'Write "next"'],
  ])('sees that %s has %s as %s', (file, from, to, said) => {
    expect(listProblems(having(file, from, to)).join('\n')).toContain(said);
  });

  it('lets nothing out that is still marked next', () => {
    const read = having(LIST, '"since": "0.4.0"', '"since": "next"');
    expect(listProblems(read)).toEqual([]);
    expect(listProblems(read, true).join('\n')).toContain('Run pnpm docs:release');
  });

  it.each([
    ['docs/benchmarks.md', '| 954,382 |', '| 954,383 |', 'the part "sql.postgres"'],
    ['README.md', '<!-- sync:drivers -->', '<!-- sync:drivers -->x', 'Run pnpm docs:sync'],
    ['README.md', '<!-- /sync -->', '', 'has no partner'],
    ['README.md', 'sync:drivers', 'sync:node', 'the part "drivers" is gone'],
  ])('sees a part that its source does not say: %s, %s', (file, from, to, said) => {
    expect(markProblems(having(file, from, to)).join('\n')).toContain(said);
  });

  it.each([
    ['README.md', '15 or 16', '14 or 15', 'say Next.js 15 and 16'],
    ['website/content/docs-nav.json', 'Koa 2 or 3', 'Koa 3 or 4', 'say Koa 2 and 3'],
    ['llms.txt', 'the five skills', 'the six skills', 'there are 5'],
    [
      'README.md',
      '## Quick start',
      'It takes 0.1 ms.\n\n## Quick start',
      '"0.1 ms" is typed by hand',
    ],
  ])('sees a claim that is not true: %s, %s', (file, from, to, said) => {
    expect(claimProblems(having(file, from, to)).join('\n')).toContain(said);
  });

  it('sees an example of the README that does not run', async () => {
    const read = having('README.md', "'path.sink': 'block' }", "'path.sink': 'stop' }");
    expect((await exampleProblems(read)).join('\n')).toContain('does not run as written');
  }, 60_000);

  it('asks what a changeset for something new adds to the list', () => {
    const file = '.changeset/new.md';
    const says = (text: string) => changesetProblems([file], () => text);
    expect(says('---\n"pengesa": minor\n---\nNew.')).toHaveLength(1);
    expect(says('---\n"pengesa": patch\n---\nFixed.')).toEqual([]);
    expect(says('---\n"pengesa": minor\n---\nNew.\n<!-- Nothing to tell: words only -->')).toEqual(
      [],
    );
    expect(changesetProblems([file, LIST], () => '"pengesa": minor')).toEqual([]);
  });

  it('asks a part that is new in a released feature to say that it is not out', () => {
    const before = features().map((one) => ({ ...one, exports: [] }));
    const [first = ''] = addedProblems(before, readFile);
    expect(first).toContain('guard is new in "injection"');
    const said = features().map((one) =>
      one.id === 'injection' ? { ...one, next: ['guard'] } : one,
    );
    const read = (path: string) => (path === LIST ? JSON.stringify(said) : readFile(path));
    expect(addedProblems(before, read)).not.toContain(first);
    expect(synced('README.md', read)).toContain(' *(`guard` in the next release)*: SQL and NoSQL');
    expect(listProblems(read, true)).toContainEqual(
      expect.stringContaining('"injection" is still'),
    );
  });

  // Two tables of the benchmarks name the same applications; one of them has no run without pengesa.
  it('counts the requests of real applications as the press page does', () => {
    const requests = figure('apps.requests', readFile);
    expect(readFile('docs/press.md')).toContain(`| ${requests} requests, **0 blocked**`);
  });

  it('writes between the marks and nowhere else', () => {
    const page = 'a <!-- sync:x -->1<!-- /sync --> b <!-- sync:x -->1<!-- /sync --> c';
    const filled = fill(page, () => '2');
    expect(filled).toBe(page.replaceAll('>1<', '>2<'));
    expect(byHand(filled)).toBe(byHand(page));
  });
});
