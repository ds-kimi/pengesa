import { ask } from './ask.ts';
import { run } from './index.ts';

// `pengesa ... | head` closes the pipe early: the command still has to finish what it writes to disk.
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EPIPE') throw error;
});

const code = await run(process.argv.slice(2), {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
  // Without a terminal there is nobody to say yes, and a command must not wait for one.
  ...(process.stdin.isTTY && process.stdout.isTTY && { ask }),
});
process.exitCode = code;
