// Serves the built site the way the real host does: clean addresses, gzip, 404 page, headers.
// `next start` refuses a static export, and the budgets need compressed answers.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { readHeaders } from './headers/read.mjs';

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
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
const COMPRESSED = /^(?:text|application)\/|svg/;

/** The files an address may stand for, best first. */
export function candidates(pathname, accept = '') {
  // An address has the same parts on every system. Windows would also climb with `\`.
  const path = posix.normalize(decodeURIComponent(pathname).replaceAll('\\', '/'));
  const name = path === '/' ? '/index' : path;
  // An agent that asks for Markdown gets it at the address of the page.
  const files = accept.includes('text/markdown')
    ? [`${name}.md`, `${name}.html`]
    : [`${name}.html`];
  return extname(path) ? [path, ...files] : files;
}

async function find(out, pathname, accept) {
  for (const file of candidates(pathname, accept)) {
    const body = await readFile(join(out, file)).catch(() => null);
    if (body) return { status: 200, file, body };
  }
  const body = await readFile(join(out, '404.html')).catch(() => Buffer.from('Not found'));
  return { status: 404, file: '404.html', body };
}

async function answer({ out, headers }, request, response) {
  const { pathname } = new URL(request.url, 'http://localhost');
  const { status, file, body } = await find(out, pathname, request.headers.accept);
  const type = TYPES[extname(file)] ?? 'application/octet-stream';
  const zip = COMPRESSED.test(type) && /\bgzip\b/.test(request.headers['accept-encoding'] ?? '');
  const policy = headers.policies[file.replace(/^\//, '')];
  response.writeHead(status, {
    ...headers.always,
    ...(policy && { 'content-security-policy': policy }),
    'content-type': type,
    'cache-control': pathname.startsWith('/_next/static/')
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=0, must-revalidate',
    vary: 'accept, accept-encoding',
    ...(zip && { 'content-encoding': 'gzip' }),
  });
  response.end(zip ? gzipSync(body) : body);
}

/** Starts on `port` (0 for a free one) and resolves once it listens. */
export async function serve({ out = OUT, port = 0 } = {}) {
  const headers = await readHeaders(out);
  const server = createServer((request, response) => {
    answer({ out, headers }, request, response).catch(() => response.writeHead(400).end());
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
