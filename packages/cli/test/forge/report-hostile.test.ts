import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { html } from '../../src/dashboard/view/html.ts';
import { CAN_LINK_FILES, link } from '../support/link.ts';
import { cli, json, project, snapshotFiles } from '../support/project.ts';

const APP: Record<string, string> = {
  'package.json': json({ name: 'shop', dependencies: { express: '5', pg: '8' } }),
  'src/secret-server.js': `import express from 'express';
import { Pool } from 'pg';
const db = new Pool();
const app = express();
app.use((req, res, next) => { db.query('SELECT 1'); next(); });
app.get('/hidden-route', (req, res) => db.query('SELECT 2'));
`,
  'src/secret-broken.js': 'export const a = (((1;\n',
  ...Object.fromEntries(
    [1, 2, 3, 4, 5, 6, 7].map((n) => [`src/secret-large-${n}.js`, `// ${'x'.repeat(2_000_000)}\n`]),
  ),
};

function reported(root: string): string[] {
  const read = (name: string) => readFileSync(join(root, '.pengesa/forge', name), 'utf8');
  return [read('report.html'), read('report.md')];
}

describe('forge report, on a repository that is not friendly', () => {
  it('names no file in the page to share, whatever the map could not read', async () => {
    const root = project(APP);
    link(join(root, 'src/secret-broken.js'), join(root, 'src/secret-link.js'));
    link(join(root, 'src'), join(root, 'secret-folder'));
    expect((await cli(root, 'forge', 'report')).code).toBe(0);
    for (const text of reported(root)) {
      expect(text).not.toContain('secret-');
      expect(text).toMatch(/7 files too large/i);
      expect(text).toMatch(/Middleware/);
      expect(text).toMatch(/only in part/i);
      expect(text).toMatch(CAN_LINK_FILES ? /2 files not read: a link/ : /1 file not read: a link/);
      expect(text).toMatch(/not be opened/);
    }
    await cli(root, 'forge', 'report', '--details');
    for (const text of reported(root)) expect(text).toContain('secret-broken.js');
  });

  it('does not write through a planted link', async () => {
    const own = {
      'report.html': 'mine',
      'map.json': 'mine',
      'map.lock.json': '{"schema":1,"ways":{}}',
    };
    const elsewhere = project(own);
    const root = project(APP);
    mkdirSync(join(root, '.pengesa/forge'), { recursive: true });
    mkdirSync(join(root, 'pengesa'));
    link(join(elsewhere, 'report.html'), join(root, '.pengesa/forge/report.html'));
    link(join(elsewhere, 'map.json'), join(root, '.pengesa/forge/map.json'));
    link(join(elsewhere, 'map.lock.json'), join(root, 'pengesa/map.lock.json'));
    for (const args of [['report'], ['map'], ['map', '--lock', '--no-write']]) {
      const ran = await cli(root, 'forge', ...args);
      expect(ran.stderr).toContain('is a link that leads out of this project');
    }
    expect(snapshotFiles(elsewhere)).toEqual(own);
  });

  it('keeps markup of a name out of the Markdown too', async () => {
    const root = project(APP);
    await cli(root, 'forge', 'report', '--name', 'x <img src=//a.test/x> [y](//a.test)');
    const [, text = ''] = reported(root);
    expect(text).not.toMatch(/(?<!\\)<img|(?<!\\)\[y\]/);
  });

  it('keeps the stars of a route, and makes no link of an address in a name', async () => {
    const root = project({
      ...APP,
      'src/secret-server.js': `${APP['src/secret-server.js']}app.get('/__a__/snake_case/*', (q, r) => db.query('SELECT 3'));\n`,
    });
    const name = 'https://a.test www.a.test &lt;b';
    await cli(root, 'forge', 'report', '--details', '--name', name);
    const [, text = ''] = reported(root);
    expect(text).toContain('# https\\://a.test www\\.a.test \\&lt;b');
    expect(text).toContain('GET /\\_\\_a\\_\\_/snake_case/\\*');
  });

  it('nor does a backslash in the name take the escape away', async () => {
    const root = project(APP);
    await cli(root, 'forge', 'report', '--name', 'x \\<img src=//a.test/x> \\[y](//a.test)');
    const [, text = ''] = reported(root);
    // An even number of backslashes stands for themselves, and leaves the tag alive.
    expect(text).toContain('# x \\\\\\<img');
    expect(text).toContain('\\\\\\[y');
  });
});

it('data that looks like finished markup is escaped', () => {
  const data = JSON.parse('{"html":"<script>1</script>"}') as unknown;
  expect(html`<p>${data}</p>`.html).not.toContain('<script>');
  expect(html`<p>${html`<b>1</b>`}</p>`.html).toBe('<p><b>1</b></p>');
});
