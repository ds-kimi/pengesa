// `pnpm docs:check`: the README and the website against the code.
import { parseArgs } from 'node:util';
import { problems } from './problems.ts';

const { values } = parseArgs({
  options: { base: { type: 'string' }, released: { type: 'boolean', default: false } },
});
const found = await problems(values);
for (const problem of found) console.error(`- ${problem}`);
if (found.length) process.exitCode = 1;
else console.log('docs ok');
