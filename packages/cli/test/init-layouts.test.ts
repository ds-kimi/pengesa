import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cli, json, project } from './support/project.ts';

const app = (start: string) =>
  json({ name: 'app', scripts: { start }, dependencies: { express: '^5.0.0' } });

describe('pengesa init on other layouts', () => {
  it('names the preload file that is there, not the one it would have written', async () => {
    const root = project({
      'package.json': app('node server.js'),
      'pengesa.js': "import { install } from 'pengesa/node';\ninstall();\n",
    });
    const { stdout } = await cli(root, 'init');
    expect(stdout).toContain('"start": "node --import ./pengesa.js server.js"');
    expect(stdout).not.toContain('pengesa.mjs');
  });

  it('prints a start script that is still JSON', async () => {
    const root = project({ 'package.json': app('node server.js --name "my app"') });
    const { stdout } = await cli(root, 'init');
    const script = /"start": (".*")$/m.exec(stdout)?.[1] ?? '';
    expect(JSON.parse(script)).toBe('node --import ./pengesa.mjs server.js --name "my app"');
  });

  it('speaks the package manager of the workspace, and ignores a stray lockfile', async () => {
    const files = { 'apps/api/package.json': app('node server.js'), 'yarn.lock': '' };
    const stray = project(files);
    expect((await cli(join(stray, 'apps/api'), 'init')).stdout).toContain('npm install pengesa');
    const yarn = project({ ...files, 'package.json': json({ workspaces: ['apps/*'] }) });
    expect((await cli(join(yarn, 'apps/api'), 'init')).stdout).toContain('yarn add pengesa');
    const pnpm = project({
      'apps/api/package.json': app('node server.js'),
      'pnpm-workspace.yaml': 'packages: [apps/*]\n',
      'pnpm-lock.yaml': '',
    });
    expect((await cli(join(pnpm, 'apps/api'), 'init')).stdout).toContain('pnpm add pengesa');
  });
});
