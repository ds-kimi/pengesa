// pnpm post dates | new "Title" | check. No dependency, no account, nothing is sent: it reads
// this copy of the repository and the public list of pull requests.
import { checkPosts } from '../../lib/blog/check/post.ts';
import { goesLive } from '../../lib/blog/post/dates.ts';
import { readPosts } from '../../lib/blog/post/read.ts';
import { createPost } from './create.ts';
import { comingDays, lostDays, ownPull } from './days.ts';
import { type Claim, openClaims } from './github.ts';

const LOCAL =
  'GitHub could not be asked: only this copy was looked at, not the open pull requests.';
const root = process.cwd();
const [command, ...words] = process.argv.slice(2);

async function claims(): Promise<Claim[]> {
  const found = await openClaims();
  if (!found) console.log(LOCAL);
  // A day that has passed cannot be asked for: its post is live.
  return (found ?? []).filter(({ day }) => goesLive(day) > new Date());
}

async function dates(): Promise<void> {
  const days = comingDays(readPosts(root), await claims(), new Date());
  for (const { day, taken } of days) console.log(`${day}  ${taken ?? 'free'}`);
  console.log('\nA post goes live at 09:00 in Paris. Run git pull first: this copy may be old.');
}

async function create(): Promise<void> {
  const { slug, day } = createPost(words.join(' '), readPosts(root), await claims(), root);
  console.log(`content/blog/${slug} is ready, for ${day}. Next:
  1. Put your GitHub name in author, and add content/authors/<name>.json if you have none.
  2. pnpm dev, then http://localhost:3000/blog/${slug}
  3. When it is finished, replace each TODO and remove the line draft: true.
  4. pnpm post check`);
}

async function check(): Promise<void> {
  const problems = checkPosts(root);
  // The build has no need of the network, and must give the same result without it.
  if (!words.includes('--local')) {
    problems.push(...lostDays(readPosts(root), await claims(), ownPull(process.env.GITHUB_REF)));
  }
  for (const problem of problems) console.error(problem);
  console.log(problems.length ? `${problems.length} to correct` : 'Posts are in order');
  process.exitCode = problems.length ? 1 : 0;
}

const commands: Record<string, () => Promise<void>> = { dates, new: create, check };
const run = commands[command ?? ''];
if (run) {
  await run().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
} else {
  console.error('pnpm post dates | new "Title" | check');
  process.exitCode = 1;
}
