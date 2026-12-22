import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Author {
  /** The name on GitHub, and of the file. */
  github: string;
  name: string;
  /** One sentence. */
  about: string;
}

const FOLDER = 'content/authors';

/** What is wrong with the file of an author, or nothing. */
export function authorProblem(github: string, root = process.cwd()): string | undefined {
  const file = join(root, FOLDER, `${github}.json`);
  const where = `${FOLDER}/${github}.json`;
  if (!/^[a-z\d](?:[a-z\d]|-(?=[a-z\d]))*$/i.test(github)) return `${github} is not a GitHub name`;
  if (!existsSync(file)) return `${where} is missing: add it with your name, github and about`;
  let author: Record<string, unknown>;
  try {
    author = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  } catch {
    return `${where} is not JSON`;
  }
  const names = Object.keys(author).toSorted().join(', ');
  if (names !== 'about, github, name') return `${where} has to have name, github and about only`;
  if (author.github !== github) return `${where} has to be named after its github`;
  const texts = [author.name, author.about];
  if (!texts.every((text) => typeof text === 'string' && text.length > 1 && text.length <= 200))
    return `${where}: name and about have to be texts of at most 200 characters`;
  return JSON.stringify(author).includes('@') ? `${where} has an address in it` : undefined;
}

export function readAuthor(github: string, root = process.cwd()): Author {
  const problem = authorProblem(github, root);
  if (problem) throw new Error(problem);
  return JSON.parse(readFileSync(join(root, FOLDER, `${github}.json`), 'utf8')) as Author;
}

export function readAuthors(root = process.cwd()): Author[] {
  return readdirSync(join(root, FOLDER)).map((name) => readAuthor(name.replace('.json', ''), root));
}
