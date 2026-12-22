import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parsePost } from '../../markdown/parse.ts';
import { type Post, postsFolder } from '../post/types.ts';
import { importsOf } from './imports.ts';

export const figuresFile = 'components/blog/post/figures.tsx';

/** The name of a figure among those of all posts. */
export function figureKey(slug: string, file: string, name: string): string {
  return `${slug}/${file}#${name}`;
}

function lineOf(slug: string, file: string, name: string): string {
  const from = `../../../${postsFolder}/${slug}/${file}`;
  const key = figureKey(slug, file, name);
  return `  '${key}': dynamic(() => import('${from}').then((all) => all.${name})),`;
}

/** The source of the list. Next only splits code, and finds its styles, from addresses written out. */
export function figuresSource(posts: Post[]): string {
  const lines = posts.flatMap(({ slug, body }) =>
    [...importsOf(parsePost(body))].map(([name, file]) => lineOf(slug, file, name)),
  );
  return `'use client';

// Written by lib/blog/syntax/figures.ts when the site is built. Not in git.
import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';

type Figure = ComponentType<{ description: string }>;

export const figures: Record<string, Figure> = {
${lines.join('\n')}
};
`;
}

/** Writes the list when it is another one: while developing, each write compiles again. */
export function writeFigures(posts: Post[], root: string = process.cwd()): void {
  const file = join(root, figuresFile);
  const source = figuresSource(posts);
  if (!existsSync(file) || readFileSync(file, 'utf8') !== source) writeFileSync(file, source);
}
