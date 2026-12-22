import { join } from 'node:path';
import { parsePost } from '../../markdown/parse.ts';
import { type Node, walk } from '../../markdown/tree.ts';
import { authorProblem } from '../authors.ts';
import { placeProblems } from '../blocks/problems.ts';
import { attributesOf } from '../blocks/value.ts';
import { readChart } from '../media/chart.ts';
import { daysTaken, type PostRead, readPosts } from '../post/read.ts';
import { type Post, postsFolder } from '../post/types.ts';
import { importsOf } from '../syntax/imports.ts';
import { imageProblem, linkProblem } from './addresses.ts';
import { folderProblems } from './folder.ts';
import { markupProblems } from './markup.ts';

const RESERVED = ['tags', 'authors'];

function chartProblem(node: Node, folder: string): string | undefined {
  try {
    readChart(folder, String(attributesOf(node).file));
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function treeProblems(tree: Node, post: Post, posts: Post[], folder: string): string[] {
  const imported = importsOf(tree);
  const places = placeProblems(tree);
  return [...walk(tree)].flatMap((node) => {
    const problems: (string | undefined)[] = markupProblems(node, imported);
    problems.push(...places.flatMap((one) => (one.node === node ? one.problem : [])));
    if (node.name === 'Chart') problems.push(chartProblem(node, folder));
    if (node.type === 'link' || node.type === 'definition') {
      problems.push(linkProblem(node.url ?? '', post, posts));
    }
    if (node.type === 'image') problems.push(imageProblem(node, folder));
    const line = node.position?.start.line ?? 1;
    return problems.flatMap((one) => (one ? [`index.mdx:${line}: ${one}`] : []));
  });
}

function textProblems(post: Post, posts: Post[], folder: string): string[] {
  try {
    return treeProblems(parsePost(post.body), post, posts, folder);
  } catch (error) {
    // The parser throws its own kind of error, with the place and the reason in its text.
    return [`index.mdx: cannot be read: ${String(error)}`];
  }
}

function problemsOf({ slug, post, problems }: PostRead, posts: Post[], root: string): string[] {
  const folder = join(root, postsFolder, slug);
  const all = problems.map((one) => `index.mdx: ${one}`);
  if (!/^_?[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || RESERVED.includes(slug)) {
    all.push('the name of the folder has to be small letters, digits and hyphens');
  }
  if (!post) return all;
  const author = authorProblem(post.author, root);
  if (author) all.push(author);
  return [...all, ...textProblems(post, posts, folder), ...folderProblems(folder)];
}

/** Everything that stops the build, for each post, as `content/blog/name/file: reason`. */
export function checkPosts(root: string = process.cwd()): string[] {
  const read = readPosts(root);
  const posts = read.flatMap(({ post }) => post ?? []);
  const wrong = read.flatMap((one) =>
    problemsOf(one, posts, root).map((problem) => `${postsFolder}/${one.slug}/${problem}`),
  );
  const twice = [...daysTaken(read)].filter(([, slugs]) => slugs.length > 1);
  return [...wrong, ...twice.map(([day, slugs]) => `${day} is taken twice: ${slugs.join(', ')}`)];
}
