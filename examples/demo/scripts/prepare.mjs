#!/usr/bin/env node
// Builds the demo shop the way a user would get it: pengesa is built and
// packed into a tarball, the shop installs that tarball with npm next to
// the real Next.js, and the shop is built for production. Run from a clean
// clone after `pnpm install`.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const demo = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(demo, '..', '..');
const pack = join(demo, '.pack');

function run(command, args, cwd) {
  console.log(`> ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function packPengesa() {
  rmSync(pack, { recursive: true, force: true });
  mkdirSync(pack);
  run('pnpm', ['build'], repo);
  run('pnpm', ['pack', '--pack-destination', pack], join(repo, 'packages', 'pengesa'));
  const tarball = readdirSync(pack).find((file) => file.endsWith('.tgz'));
  if (!tarball) throw new Error('pnpm pack produced no tarball');
  // A fixed name, so package.json can point at it whatever the version.
  renameSync(join(pack, tarball), join(pack, 'pengesa.tgz'));
  // npm keeps an installed tarball package when its version has not
  // changed; removing it makes the new build the one installed.
  rmSync(join(demo, 'node_modules', 'pengesa'), { recursive: true, force: true });
}

packPengesa();
// No lockfile: the tarball changes with every build, so a lock would too.
run('npm', ['install', '--no-package-lock', '--no-audit', '--no-fund'], demo);
run('npm', ['run', 'build'], demo);
