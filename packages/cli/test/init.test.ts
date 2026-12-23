import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cli, installed, json, project, snapshotFiles } from './support/project.ts';

const PAGE = 'export default function Page() { return null; }\n';

const nextApp = (version: string, extra: Record<string, string> = {}, dir = 'app') => ({
  'package.json': json({
    name: 'app',
    scripts: { dev: 'next dev' },
    dependencies: { next: version },
  }),
  'tsconfig.json': '{}',
  [`${dir}/page.tsx`]: PAGE,
  ...installed('next', version),
  ...extra,
});

describe('pengesa init on Next.js', () => {
  it('creates instrumentation.ts in monitor mode and prints the next steps', async () => {
    const root = project(nextApp('16.5.3'));
    const { code, stdout } = await cli(root, 'init');
    expect(code).toBe(0);
    expect(stdout).toContain('Next.js 16.5.3, npm, TypeScript');
    const written = readFileSync(join(root, 'instrumentation.ts'), 'utf8');
    expect(written).toContain("import { register as pengesa } from 'pengesa/next';");
    expect(written).toContain("pengesa({ mode: 'monitor' });");
    expect(stdout).toMatch(/1\. npm install pengesa\n {2}2\. Run the app \(npm run dev\)/);
    expect(stdout).toContain('npx pengesa doctor');
    expect(snapshotFiles(root)['proxy.ts']).toBeUndefined();
  });

  it('changes nothing when run twice', async () => {
    const root = project(nextApp('16.5.3'));
    await cli(root, 'init', '--edge');
    const before = snapshotFiles(root);
    const { stdout } = await cli(root, 'init', '--edge');
    expect(snapshotFiles(root)).toEqual(before);
    expect(stdout).toContain('unchanged  instrumentation.ts already uses pengesa');
    expect(stdout).toContain('unchanged  proxy.ts already uses pengesa');
  });

  it('puts the file in src/ for the src layout', async () => {
    const root = project(nextApp('16.5.3', {}, 'src/app'));
    await cli(root, 'init');
    expect(snapshotFiles(root)['src/instrumentation.ts']).toContain('pengesa/next');
  });

  it('never edits an existing instrumentation file and prints the lines to add', async () => {
    const own = 'export function register() {\n  console.log("mine");\n}\n';
    const root = project(nextApp('16.5.3', { 'instrumentation.js': own }));
    const { stdout } = await cli(root, 'init');
    expect(snapshotFiles(root)['instrumentation.js']).toBe(own);
    expect(snapshotFiles(root)['instrumentation.ts']).toBeUndefined();
    expect(stdout).toContain('exists     instrumentation.js: not edited. Add these lines:');
    expect(stdout).toContain("    pengesa({ mode: 'monitor' });");
  });

  it('writes middleware.ts for Next 15 and proxy.ts for 16 on an Edge host', async () => {
    const fifteen = project(nextApp('15.5.31', { 'wrangler.toml': '' }));
    const { stdout } = await cli(fifteen, 'init');
    expect(stdout).toContain('Edge or function host: Cloudflare (wrangler.toml)');
    expect(snapshotFiles(fifteen)['middleware.ts']).toContain(
      'export const middleware = withPengesa(',
    );
    const sixteen = project(nextApp('16.5.3', { 'vercel.json': '{}' }));
    await cli(sixteen, 'init');
    expect(snapshotFiles(sixteen)['proxy.ts']).toContain('export const proxy = withPengesa(');
    const optedOut = project(nextApp('16.5.3', { 'vercel.json': '{}' }));
    await cli(optedOut, 'init', '--no-edge');
    expect(snapshotFiles(optedOut)['proxy.ts']).toBeUndefined();
  });

  it('keeps an existing middleware file on Next 16 instead of adding proxy.ts', async () => {
    const root = project(
      nextApp('16.5.3', { 'middleware.ts': 'export function middleware() {}\n' }),
    );
    const { stdout } = await cli(root, 'init', '--edge');
    expect(snapshotFiles(root)['proxy.ts']).toBeUndefined();
    expect(stdout).toContain('exists     middleware.ts: not edited.');
    // Next runs the export named after the file, and no other.
    expect(stdout).toContain('export const middleware = withPengesa(yourFunction');
  });

  it('writes middleware.ts on Next 15 beside a proxy.ts, which that version does not read', async () => {
    const root = project(nextApp('15.5.31', { 'proxy.ts': 'export const target = 1;\n' }));
    await cli(root, 'init', '--edge');
    expect(snapshotFiles(root)['middleware.ts']).toContain('export const middleware');
  });

  it('adds no second file beside an instrumentation.tsx', async () => {
    const root = project(nextApp('16.5.3', { 'instrumentation.tsx': '' }));
    expect((await cli(root, 'init')).stdout).toContain('exists     instrumentation.tsx');
  });

  it('writes nothing with --dry-run', async () => {
    const root = project(nextApp('16.5.3', { 'pnpm-lock.yaml': '' }));
    const before = snapshotFiles(root);
    const { stdout } = await cli(root, 'init', '--dry-run');
    expect(snapshotFiles(root)).toEqual(before);
    expect(stdout).toContain('would create instrumentation.ts');
    expect(stdout).toContain('pnpm add pengesa');
  });
});

describe('pengesa init on a Node server', () => {
  it('creates a preload file and prints the new start script', async () => {
    const root = project({
      'package.json': json({
        type: 'commonjs',
        scripts: { start: 'node server.js' },
        dependencies: { express: '^5.0.0', pengesa: '^1.0.0' },
      }),
      ...installed('express', '5.3.0'),
    });
    const { stdout } = await cli(root, 'init');
    expect(stdout).toContain('Express 5.3.0, npm, JavaScript');
    expect(snapshotFiles(root)['pengesa.mjs']).toContain("install({ mode: 'monitor' });");
    expect(stdout).toContain('"start": "node --import ./pengesa.mjs server.js"');
    expect(stdout).not.toContain('npm install pengesa');
  });

  it('detects Koa and writes the same preload file', async () => {
    const root = project({
      'package.json': json({
        type: 'module',
        scripts: { start: 'node app.js' },
        dependencies: { koa: '^3.0.0', pengesa: '^1.0.0' },
      }),
      ...installed('koa', '3.3.1'),
    });
    const { stdout } = await cli(root, 'init');
    expect(stdout).toContain('Koa 3.3.1, npm, JavaScript');
    expect(snapshotFiles(root)['pengesa.mjs']).toContain("install({ mode: 'monitor' });");
    expect(stdout).toContain('"start": "node --import ./pengesa.mjs app.js"');
  });

  it('fails without a package.json', async () => {
    const { code, stderr } = await cli(project({}), 'init');
    expect(code).toBe(1);
    expect(stderr).toContain('No package.json');
  });
});

describe('pengesa init on an MCP server', () => {
  const server = (dependencies: Record<string, string>) =>
    project({
      'package.json': json({ name: 'tools', scripts: { start: 'node server.js' }, dependencies }),
    });

  it('keeps stdout for the protocol, and says that only guarded tools are checked', async () => {
    for (const sdk of ['@modelcontextprotocol/sdk', '@modelcontextprotocol/server']) {
      const root = server({ [sdk]: '^1.32.0' });
      const { stdout } = await cli(root, 'init');
      const written = snapshotFiles(root)['pengesa.mjs'];
      expect(written).toContain('log: console.error, sinks: [stdoutSink(console.error)]');
      expect(stdout).toContain("guardTool('name', handler)");
      expect(stdout).toContain('Attacks are reported on stderr');
    }
  });

  it('leaves an app with a web framework as it was: its tools answer over HTTP', async () => {
    const root = server({ '@modelcontextprotocol/sdk': '^1.32.0', express: '^5.0.0' });
    const { stdout } = await cli(root, 'init');
    expect(snapshotFiles(root)['pengesa.mjs']).not.toContain('console.error');
    expect(stdout).toContain('Attacks are reported on stdout');
  });
});
