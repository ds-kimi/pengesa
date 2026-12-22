// The walkthrough of docs/guides/forge.md run for real: the hole, the map,
// the proof, then the same request with the detector on and with the query
// fixed. Everything the frames show was printed by these commands.
import { execFileSync, spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { writeApp } from './app.mjs';

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function shell(dir, command) {
  const output = execFileSync('sh', ['-c', command], { cwd: dir, encoding: 'utf8' });
  return { command, output: output.trimEnd() };
}

/** Starts `source` as server.js, opens each invoice as Ann with curl, and stops it. */
async function visit(app, source, args, ids) {
  const port = await freePort();
  app.write('server.js', source.replace('app.listen(3000)', `app.listen(${port})`));
  const server = spawn(process.execPath, [...args, 'server.js'], { cwd: app.dir, stdio: 'ignore' });
  const url = `localhost:${port}/api/invoices`;
  try {
    execFileSync('curl', ['-s', '--retry', '20', '--retry-connrefused', '--retry-delay', '1', url]);
    return ids.map((id) => shell(app.dir, `curl -s -H "x-user: ann" ${url}/${id}`));
  } finally {
    server.kill('SIGKILL');
  }
}

/** Every step of the recording. The app and its servers are gone when it returns. */
export async function recordForge(repo) {
  const app = writeApp(repo);
  const { first, watched, fixed } = app.states;
  const on = ['--import', './pengesa.mjs'];
  try {
    const [leak] = await visit(app, first, [], [2]);
    const map = shell(app.dir, 'npx pengesa forge map');
    for (const [path, text] of app.detector) app.write(path, text);
    const detector = shell(app.dir, 'cat pengesa/detectors/invoice-owner.js');
    const check = shell(app.dir, 'npx pengesa forge check');
    const [refused] = await visit(app, watched, on, [2]);
    const [own, other] = await visit(app, fixed, on, [1, 2]);
    return { leak, map, detector, check, refused, own, other };
  } finally {
    rmSync(app.dir, { recursive: true, force: true });
  }
}
