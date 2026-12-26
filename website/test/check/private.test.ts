import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { test } from 'node:test';

const root = join(import.meta.dirname, '..', '..');
const IMPORT = /(?:from|import)\s*\(?\s*'(\.[^']+)'/g;

/** Every file of ours that the live check brings to the browser. */
function reached(entry: string, seen = new Map<string, string>()): Map<string, string> {
  if (seen.has(entry) || !/\.tsx?$/.test(entry)) return seen;
  const source = readFileSync(entry, 'utf8');
  seen.set(entry, source);
  for (const [, path] of source.matchAll(IMPORT)) reached(join(dirname(entry), path ?? ''), seen);
  return seen;
}

const files = reached(join(root, 'components/check/check.tsx'));

test('the live check has no way to send what is typed', () => {
  assert.ok([...files.keys()].some((file) => file.endsWith(join(sep, 'sql', 'inject.ts'))));
  const send = /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|new Image|<form/;
  for (const [file, source] of files) assert.doesNotMatch(source, send, file);
});

test('a value never becomes HTML', () => {
  const html = /dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|document\.write/;
  for (const [file, source] of files) assert.doesNotMatch(source, html, file);
});
