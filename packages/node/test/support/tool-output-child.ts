// Run in a child process with its stdin and stdout on pipes, as an MCP server
// is. The argument says how pengesa is installed, and when.
import { stdoutSink } from '@pengesa/core';
import { guardTool, install } from '../../src/index.ts';

const print = (line: string) => void process.stderr.write(`${line}\n`);
const how = process.argv[2];
const tool = () => guardTool('echo', (value: string) => value);
const early = how === 'late' ? tool() : undefined;
if (how === 'quiet') install({}, { log: print, sinks: [stdoutSink(print)] });
else if (how === 'line') install({}, { sinks: [] });
else if (how === 'sink') install({}, { log: false });
else if (how === 'off') install({ mode: 'off' }, { log: false });
else install();
for (const one of [early, tool(), tool()]) one?.('x');
