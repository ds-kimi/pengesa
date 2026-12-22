// The code blocks of docs/guides/forge.md, put together the way a reader does:
// the recording shows what the page says, or fails when the page has changed.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const FENCE = /^```\w+[^\n]*\n([\s\S]*?)^```$/gm;

function find(blocks, start) {
  const block = blocks.find((code) => code.startsWith(start));
  if (!block) throw new Error(`docs/guides/forge.md has no block that starts with: ${start}`);
  return block;
}

/** Replaces the one place where `from` matches; a page that changed must not record half a story. */
function swap(source, from, to) {
  if (!from.test(source)) throw new Error(`the app of the guide no longer has ${from}`);
  return source.replace(from, () => to.trim());
}

/** The three states of the walkthrough: as written, with the user told, with the query fixed. */
function servers(blocks) {
  const first = find(blocks, '// server.js');
  const [importLine, ...use] = find(blocks, 'import { setUser }').split('\n');
  const known = swap(first, /app\.use\([\s\S]*?^\}\);/m, use.join('\n'));
  const watched = known.replace(
    "import express from 'express';",
    (line) => `${line}\n${importLine}`,
  );
  const fix = find(blocks, 'const invoice = db\n');
  return { first, watched, fixed: swap(watched, /const invoice = .*;/, fix) };
}

/** The detector, its cases and pengesa.mjs with the detector set to block. */
function detectorFiles(blocks) {
  const files = [];
  for (const name of ['invoice-owner.js', 'invoice-owner.cases.js', 'index.js']) {
    const path = `pengesa/detectors/${name}`;
    files.push([path, find(blocks, `// ${path}`)]);
  }
  const on = find(blocks, "install(\n  { mode: 'monitor', rules:");
  return [...files, ['pengesa.mjs', swap(find(blocks, '// pengesa.mjs'), /^install\(.*\);/m, on)]];
}

/** The states of server.js and the files the walkthrough adds, from the page in `repo`. */
export function walkthrough(repo) {
  const page = readFileSync(join(repo, 'docs', 'guides', 'forge.md'), 'utf8');
  const blocks = [...page.matchAll(FENCE)].map((match) => match[1]);
  return { states: servers(blocks), detector: detectorFiles(blocks) };
}
