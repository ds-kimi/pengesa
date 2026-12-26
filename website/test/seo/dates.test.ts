import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { livePosts } from '../../lib/blog/posts.ts';
import { lastChange } from '../../lib/history/changed.ts';
import { sameSpaces, wordsOfCode } from '../../lib/history/words.ts';
import { listChanged, postChanged } from '../../lib/seo/dates.ts';
import { blogWith, postText } from '../support/blog.ts';

function history() {
  const root = mkdtempSync(join(tmpdir(), 'history-'));
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], {
      cwd: root,
      env: { ...process.env, GIT_COMMITTER_DATE: day, GIT_AUTHOR_DATE: day },
    });
  let day = '';
  const commit = (date: string) => {
    day = `${date}T12:00:00Z`;
    git('add', '-A');
    git('commit', '-qm', date);
  };
  git('init', '-q');
  return {
    root,
    commit,
    write: (name: string, text: string) => writeFileSync(join(root, name), text),
  };
}

test('a document has the day its text changed, not of a new line break or a move', () => {
  const { root, commit, write } = history();
  write('a.md', '# A\n\nOne two three.\n');
  commit('2027-01-01');
  write('a.md', '# A\n\nOne two four.\n');
  commit('2027-01-02');
  write('a.md', '# A\n\nOne two\nfour.\n');
  commit('2027-01-03');
  mkdirSync(join(root, 'docs'));
  renameSync(join(root, 'a.md'), join(root, 'docs/a.md'));
  commit('2027-01-04');
  assert.equal(lastChange('docs/a.md', sameSpaces, root), '2027-01-02');
  assert.equal(lastChange('none.md', sameSpaces, root), undefined);
});

test('a component has the day its words changed, not its styles', () => {
  const { root, commit, write } = history();
  write('a.tsx', "import a from './a';\nconst A = () => <p className={a.b}>Hello</p>;\n");
  commit('2027-01-01');
  write('a.tsx', 'const A = () => (\n  // Bigger.\n  <p className="big">Hello</p>\n);\n');
  commit('2027-01-02');
  assert.equal(lastChange('a.tsx', wordsOfCode, root), '2027-01-01');
  write('a.tsx', 'const A = () => <p className="big">Hello you</p>;\n');
  commit('2027-01-03');
  assert.equal(lastChange('a.tsx', wordsOfCode, root), '2027-01-03');
});

test('a cut history stops the build', () => {
  const { root, commit, write } = history();
  write('a.md', 'a');
  commit('2027-01-01');
  write('a.md', 'b');
  commit('2027-01-02');
  const copy = mkdtempSync(join(tmpdir(), 'cut-'));
  execFileSync('git', ['clone', '-q', '--depth', '1', `file://${root}`, copy]);
  assert.throws(() => lastChange('a.md', sameSpaces, copy), /history is cut/);
});

test('a post and the lists that show it take the day it goes live', () => {
  const root = blogWith({
    'one/index.mdx': postText({ date: '2027-01-10' }),
    'two/index.mdx': postText({ date: '2027-01-12' }),
  });
  const at = (time: string) => livePosts(new Date(time), root);
  assert.equal(listChanged(at('2027-01-12T07:59:00Z')), '2027-01-10');
  const due = at('2027-01-12T08:00:00Z');
  assert.equal(listChanged(due), '2027-01-12');
  assert.deepEqual(due.map(postChanged), ['2027-01-12', '2027-01-10']);
  assert.equal(postChanged({ date: '2027-01-12', updated: '2027-02-01' }), '2027-02-01');
});

test('a worker of the build takes the days that the main process read', async () => {
  const read = await import('../../lib/seo/dates.ts');
  const day = read.filesChanged(['website/lib/seo/pages.ts']);
  const none = read.filesChanged(['website/not-committed.ts']);
  // A file that has a day of its own shows that the history was not asked again.
  const days = [...read.knownDays, ['only/given.ts', '2020-01-01']];
  process.env.SITE_DAYS = JSON.stringify(days);
  try {
    const worker: typeof read = await import(`../../lib/seo/dates.ts?${'worker'}`);
    assert.equal(worker.filesChanged(['website/lib/seo/pages.ts']), day);
    assert.equal(worker.filesChanged(['website/not-committed.ts']), none);
    assert.equal(worker.filesChanged(['only/given.ts']), '2020-01-01');
  } finally {
    delete process.env.SITE_DAYS;
  }
});
