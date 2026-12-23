import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MARK } from '../../src/forge/report/page/page.ts';
import { cli, json, project } from '../support/project.ts';
import { cases, OWNER, PENGESA } from './check/app.ts';

const SECRET = 'sk_live_4eC39HqLyjWDarjtT1zdp7dc';

const APP: Record<string, string> = {
  ...PENGESA,
  'package.json': json({ name: 'shop', type: 'module', dependencies: { next: '16.0.0', pg: '8' } }),
  'app/api/invoices/[id]/route.ts': `import { Pool } from 'pg';
const pool = new Pool({ password: '${SECRET}' });
export const GET = async (_: Request, { params }: any) =>
  Response.json(await pool.query('SELECT * FROM invoices WHERE id = $1', [(await params).id]));`,
  'app/api/secret-search/route.ts': `import { Pool } from 'pg';
const pool = new Pool();
export const GET = async (r: Request) => Response.json(await pool.query(\`SELECT \${r.url}\`));`,
  'app/api/health/route.ts': `export const GET = () => new Response('ok');`,
  'pengesa/detectors/owner.ts': OWNER,
  'pengesa/detectors/owner.cases.ts': cases('owner'),
  'pengesa/detectors/broken.ts': `import { nothing } from '../../${SECRET}.js';\nexport default nothing;`,
};

const FOLDER = '.pengesa/forge';

async function report(files: Record<string, string>, ...argv: string[]) {
  const root = project(files);
  const ran = await cli(root, 'forge', 'report', ...argv);
  const read = (name: string) => readFileSync(join(root, FOLDER, name), 'utf8');
  return { root, ran, read };
}

describe('forge report', () => {
  it('says what is watched, and by what proof, in both forms', async () => {
    const { ran, read } = await report(APP);
    expect(ran).toMatchObject({ code: 0, stderr: '' });
    for (const text of [read('report.html'), read('report.md')]) {
      expect(text).toContain('3 ways into this app');
      expect(text).toContain('app.invoice-owner');
      expect(text).toContain('2 attacks caught, 2 that nothing else refuses');
      expect(text).toContain('which does not load');
    }
    expect(read('report.md')).toContain('| Watched by a proved detector | 1 |');
    expect(read('report.md')).toContain('| No detector, check or answer yet | 1 |');
    expect(read('.gitignore')).toBe('*\n');
  });

  it('holds no route, file, value, secret or path of the machine', async () => {
    const { root, read } = await report(APP);
    for (const text of [read('report.html'), read('report.md')])
      for (const hidden of [
        ...[SECRET, root, '/api/', 'route.ts', 'secret-search', 'SELECT', 'ann', 'invoices'],
        'An invoice is read without checking',
      ])
        expect(text).not.toContain(hidden);
  });

  it('names what nobody watches with --details, and says to keep it', async () => {
    const { root, ran, read } = await report(APP, '--details');
    expect(ran.stdout).toContain('do not publish it');
    for (const text of [read('report.html'), read('report.md')]) {
      expect(text).toContain('Keep it to yourself');
      expect(text).toContain('GET /api/secret-search');
      expect(text).toContain('An invoice is read without checking');
      for (const hidden of [SECRET, root, 'SELECT']) expect(text).not.toContain(hidden);
    }
  });

  it('is one file that loads and runs nothing, whatever the names in it', async () => {
    const name = '<img src=x onerror=alert(1)>';
    const { read } = await report(APP, '--name', name);
    const page = read('report.html');
    expect(page).not.toContain(name);
    expect(page).toContain("default-src 'none'; style-src 'unsafe-inline'");
    expect(page).not.toMatch(/<script|<link|<img|@import|url\(/);
  });

  it('is of use before the first detector, and goes where it is asked to', async () => {
    const files = { 'package.json': APP['package.json'] as string };
    const { root, ran } = await report(files, '--out', 'public report', '--name', 'Acme');
    expect(ran.code).toBe(0);
    expect(existsSync(join(root, FOLDER))).toBe(false);
    const text = readFileSync(join(root, 'public report/report.md'), 'utf8');
    expect(text).toContain('# Acme: ways in and detectors');
    expect(text).toContain('None written yet');
    expect(text).toContain('No way in was found.');
  });

  it.each([
    ['is not in use', { 'pengesa/detectors/index.ts': 'export default [];' }, '; not in use'],
    ['has no proof', { 'pengesa/detectors/owner.cases.ts': cases('owner', []) }, 'does not hold'],
  ])('does not call a way in watched when its detector %s', async (_, more, says) => {
    const { read } = await report({ ...APP, ...more });
    expect(read('report.md')).not.toContain('| Watched by a proved detector |');
    expect(read('report.md')).toContain(says);
  });

  it('counts a job apart, and an answer no longer once the way in has changed', async () => {
    const job = `import { guardJob } from 'pengesa/node';
import { Pool } from 'pg';
const pool = new Pool();
guardJob('digest', () => pool.query('SELECT 1'));`;
    const root = project({ ...APP, 'lib/job.ts': job });
    await cli(root, 'forge', 'map', '--lock');
    await cli(root, 'forge', 'map', '--none', 'GET /api/secret-search', '--reason', 'public');
    const route = join(root, 'app/api/secret-search/route.ts');
    writeFileSync(route, readFileSync(route, 'utf8').replace('SELECT', 'DELETE'));
    await cli(root, 'forge', 'report');
    const text = readFileSync(join(root, FOLDER, 'report.md'), 'utf8');
    expect(text).toContain('| Started by the app itself | 1 |');
    expect(text).toContain('| No detector, check or answer yet | 1 |');
    expect(text).not.toContain('Answered');
  });

  it('counts no detector for a call of a kind it never sees', async () => {
    const other = `import { exec } from 'node:child_process';
export const GET = async (_: Request, { params }: any) => exec('convert ' + (await params).id);`;
    const { read } = await report({ ...APP, 'app/api/invoices/[id]/route.ts': other });
    expect(read('report.md')).toContain('| No detector, check or answer yet | 2 |');
    expect(read('report.md')).not.toContain('Watched by a proved detector');
  });

  it('counts a way in as answered until it changes', async () => {
    const root = project(APP);
    await cli(root, 'forge', 'map', '--lock');
    await cli(root, 'forge', 'map', '--none', 'GET /api/secret-search', '--reason', 'public');
    await cli(root, 'forge', 'report');
    const text = readFileSync(join(root, FOLDER, 'report.md'), 'utf8');
    expect(text).toContain('| Answered: needs no detector | 1 |');
    expect(text).not.toContain('No detector, check');
  });

  it('does not round one that is left to none, nor the others to all', async () => {
    const calls = "import { Pool } from 'pg';\nconst db = new Pool();\n";
    const route = (n: number, check: string) =>
      `app.get('/r${n}', ${check}(q, s) => db.query('SELECT 1'));\n`;
    const many = Array.from({ length: 400 }, (_, n) => route(n, 'requireUser, ')).join('');
    const { read } = await report({
      'package.json': json({ name: 'big', dependencies: { express: '5', pg: '8' } }),
      'app.js': `import express from 'express';\n${calls}const app = express();\n${many}${route(400, '')}`,
    });
    expect(read('report.html')).toMatch(/in sight<.*?>400<.*?&gt;99%/s);
    expect(read('report.html')).toMatch(/or answer yet<.*?>1<.*?&lt;1%/s);
  });

  it('draws the mark of the brand', () => {
    const file = new URL('../../../../brand/mark.svg', import.meta.url);
    expect(readFileSync(file, 'utf8')).toContain(`d="${MARK}"`);
  });
});
