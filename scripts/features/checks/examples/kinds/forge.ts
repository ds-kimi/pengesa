import { type Block, namedFiles } from '../../../../../tests/support/docs.ts';
import type { Problem, Read } from '../../../list.ts';
import { cli } from '../app.ts';
import { failed, PAGE } from './failed.ts';

const FORGE = 'docs/guides/forge.md';
const express = {
  'package.json': '{"name":"invoices","type":"module","dependencies":{"express":"5"}}',
};

/** What a command prints is what the page shows. */
function shows(all: Block[], start: RegExp, out: string): Problem[] {
  const block = all.find(({ code }) => start.test(code));
  if (!block)
    return [
      `${PAGE}: no example matches ${start}. Put it back, or correct scripts/features/checks/examples/kinds/forge.ts.`,
    ];
  const shown = block.code.replace(/^\$ .*\n/, '').trimEnd();
  return out.includes(shown) ? [] : [failed(block, `It prints:\n${out}`)];
}

/** The app of the forge guide, with the detector as the README has it. */
export async function forgeProblems(all: Block[], read: Read): Promise<Problem[]> {
  const guide = namedFiles(read(FORGE));
  const server = (guide['server.js'] ?? '').replace(/^.*\n/, '');
  const cases = Object.entries(guide).filter(([name]) => name.endsWith('.cases.js'));
  const own = Object.fromEntries([...cases, ...Object.entries(namedFiles(read(PAGE)))]);
  const [map, check] = await Promise.all([
    cli({ ...express, 'server.js': server }, 'forge', 'map'),
    cli({ ...express, ...own }, 'forge', 'check'),
  ]);
  return [
    ...shows(all, /^invoices · Express/, map.out),
    ...shows(all, /^\$ npx pengesa forge check/, check.out),
  ];
}
