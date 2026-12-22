// Serves the built site the way the real host does: clean addresses, gzip, 404 page.
// `next start` refuses a static export, and the budgets need compressed answers.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const OUT = join(import.meta.dirname, '..', 'out');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
const COMPRESSED = /^(?:text|application)\/|svg/;

/** The files an address may stand for, best first. */
export function candidates(pathname) {
  const path = normalize(decodeURIComponent(pathname)).replace(/^(?:\.\.(?:\/|$))+/, '');
  if (path === '/') return ['/index.html'];
  return extname(path) ? [path, `${path}.html`] : [`${path}.html`];
}

async function find(out, pathname) {
  for (const file of candidates(pathname)) {
    const body = await readFile(join(out, file)).catch(() => null);
    if (body) return { status: 200, file, body };
  }
  const body = await readFile(join(out, '404.html')).catch(() => Buffer.from('Not found'));
  return { status: 404, file: '404.html', body };
}

async function answer(out, request, response) {
  const { pathname } = new URL(request.url, 'http://localhost');
  const { status, file, body } = await find(out, pathname);
  const type = TYPES[extname(file)] ?? 'application/octet-stream';
  const zip = COMPRESSED.test(type) && /\bgzip\b/.test(request.headers['accept-encoding'] ?? '');
  response.writeHead(status, {
    'content-type': type,
    'cache-control': pathname.startsWith('/_next/static/')
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=0, must-revalidate',
    ...(zip && { 'content-encoding': 'gzip', vary: 'accept-encoding' }),
  });
  response.end(zip ? gzipSync(body) : body);
}

/** Starts on `port` (0 for a free one) and resolves once it listens. */
export function serve({ out = OUT, port = 0 } = {}) {
  const server = createServer((request, response) => {
    answer(out, request, response).catch(() => response.writeHead(400).end());
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() });
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await serve({ port: Number(process.env.PORT ?? 4173) });
  console.log(`Serving out/ on ${url}`);
}
