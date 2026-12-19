// Enforces the code structure limits: at most 5 functions per file, 30 lines
// per function, 150 lines per file and 5 source files per folder (index.ts
// not counted). Files that hold only data (no function, no class) are exempt.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { countsForFolder, listSourceFiles } from './structure/files.mjs';
import { analyse } from './structure/functions.mjs';

export const LIMITS = {
  functionsPerFile: 5,
  linesPerFunction: 30,
  linesPerFile: 150,
  filesPerFolder: 5,
};

/** Problems for one file; true in `isCode` when it is more than data. */
export function checkFile(file, text) {
  const problems = [];
  const { functions, classes, errors } = analyse(file, text);
  if (errors.length) problems.push(`${file}: does not parse (${errors[0].message})`);
  const isCode = functions.length > 0 || classes > 0;
  const lines = text.endsWith('\n') ? text.split('\n').length - 1 : text.split('\n').length;
  if (isCode && lines > LIMITS.linesPerFile) {
    problems.push(`${file}: ${lines} lines (max ${LIMITS.linesPerFile})`);
  }
  const counted = functions.filter((f) => f.counted).length;
  if (counted > LIMITS.functionsPerFile) {
    problems.push(`${file}: ${counted} functions (max ${LIMITS.functionsPerFile})`);
  }
  for (const f of functions) {
    if (f.lines > LIMITS.linesPerFunction) {
      problems.push(
        `${file}:${f.line}: function of ${f.lines} lines (max ${LIMITS.linesPerFunction})`,
      );
    }
  }
  return { problems, isCode };
}

/** Problems for folders holding too many code files. */
export function checkFolders(codeFiles) {
  const byFolder = new Map();
  for (const file of codeFiles) {
    if (!countsForFolder(file) || /(?:^|\/)index\.[cm]?[jt]sx?$/.test(file)) continue;
    const dir = dirname(file);
    byFolder.set(dir, [...(byFolder.get(dir) ?? []), file]);
  }
  const problems = [];
  for (const [dir, files] of byFolder) {
    if (files.length > LIMITS.filesPerFolder) {
      problems.push(
        `${dir}/: ${files.length} source files (max ${LIMITS.filesPerFolder}); group them into subfolders`,
      );
    }
  }
  return problems;
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const problems = [];
  const codeFiles = [];
  for (const file of listSourceFiles(root)) {
    const result = checkFile(file, readFileSync(join(root, file), 'utf8'));
    problems.push(...result.problems);
    if (result.isCode) codeFiles.push(file);
  }
  problems.push(...checkFolders(codeFiles));
  if (problems.length) {
    console.error(`Structure limits broken:\n  ${problems.join('\n  ')}`);
    process.exitCode = 1;
  } else console.log(`structure ok (${codeFiles.length} code files)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
