import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { codeProblems } from './code.ts';

const ALLOWED = /^(?:index\.mdx|[\w-]+\.(?:tsx?|json|module\.css|png|webp))$/;

function styleProblems(source: string): string[] {
  const wrong = /@import|url\(|expression\(|:global/i.exec(source);
  return wrong ? [`has ${wrong[0]}: a style neither loads files nor changes the page`] : [];
}

/** What is wrong with the files beside `index.mdx`. */
export function folderProblems(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    if (!ALLOWED.test(name)) return [`${name} is not a kind of file that a post can have`];
    const read = () => readFileSync(join(folder, name), 'utf8');
    if (/\.tsx?$/.test(name)) return codeProblems(name, read()).map((one) => `${name}:${one}`);
    if (name.endsWith('.css')) return styleProblems(read()).map((one) => `${name} ${one}`);
    return [];
  });
}
