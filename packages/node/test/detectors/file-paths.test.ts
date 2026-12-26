import fs from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { defineDetector } from '@pengesa/core';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';

// A `file` detector is told the file that `fs` opens, however it was named.

const told: string[] = [];
let app: TestApp;

const open = (given: fs.PathLike) => {
  try {
    fs.readFileSync(given);
  } catch {
    // Most of them name no file: only what the detector was told counts.
  }
};

beforeAll(async () => {
  app = await startApp(
    { mode: 'block' },
    {
      '/text': (req, res) => void res.end(open(param(req.url, 'v'))),
      '/bytes': (req, res) => void res.end(open(Buffer.from(param(req.url, 'v')))),
      '/url': (req, res) => void res.end(open(new URL(param(req.url, 'v')))),
    },
    {
      detectors: [
        defineDetector({
          id: 'app.files',
          on: 'file',
          routes: ['/text', '/bytes', '/url'],
          why: 'says what it was told',
          check: ({ call }) => void told.push(call.path),
        }),
      ],
    },
  );
});
afterAll(() => app.server.close());
beforeEach(() => void told.splice(0));

const ask = async (route: string, value: string) => {
  await (await app.get(`${route}?v=${encodeURIComponent(value)}`)).text();
  expect(app.errors).toEqual([]);
};

it.each(['/text', '/bytes'])('takes `file:` in %s for a folder, as `fs` does', async (route) => {
  await ask(route, 'file:/../package.json');
  expect(told).toEqual([resolve('package.json')]);
});

it('takes a URL for the file it names', async () => {
  const file = join(import.meta.dirname, 'a b.txt');
  await ask('/url', pathToFileURL(file).href);
  expect(told).toEqual([file]);
});
