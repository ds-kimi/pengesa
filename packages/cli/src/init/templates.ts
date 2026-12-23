// The files `init` writes, and the lines it prints when a file of the same
// name exists. Text only: `init` never parses or edits a user's file.

export const NEXT_INSTRUMENTATION = `import { register as pengesa } from 'pengesa/next';

// Monitor mode reports attacks on stdout and blocks nothing. Once
// \`pengesa replay\` and a few days of reports look right, set mode 'block'
// and name each detection rule: \`pengesa doctor\` prints the lines.
export function register() {
  pengesa({ mode: 'monitor' });
}
`;

export const NEXT_INSTRUMENTATION_LINES = `import { register as pengesa } from 'pengesa/next';

// first line inside your register() function:
  pengesa({ mode: 'monitor' });`;

/** `__NAME__` is `proxy` (Next 16) or `middleware` (Next 15). */
export const NEXT_PROXY = `import { withPengesa } from 'pengesa/next';

// Runs the request layer in front of the app on runtimes where pengesa
// cannot sit in the HTTP server itself (Edge, hosts that run the app as a
// function). Keep the mode the same as in instrumentation.
export const __NAME__ = withPengesa(undefined, { mode: 'monitor' });
`;

export const NEXT_PROXY_LINES = `import { withPengesa } from 'pengesa/next';

// wrap your function (it receives the request first):
export const __NAME__ = withPengesa(yourFunction, { mode: 'monitor' });`;

export const NODE_PRELOAD = `import { install } from 'pengesa/node';

// Loaded with \`node --import ./pengesa.mjs\`, before the app, so the HTTP
// server and the database drivers are hooked before the app loads them.
// Monitor mode reports attacks on stdout and blocks nothing. To block, set
// mode 'block' and name each detection rule: \`pengesa doctor\` prints the lines.
install({ mode: 'monitor' });
`;

export const NODE_PRELOAD_LINES = `import { install } from 'pengesa/node';

install({ mode: 'monitor' });`;

export const MCP_PRELOAD = `import { stdoutSink } from 'pengesa';
import { install } from 'pengesa/node';

// Loaded with \`node --import ./pengesa.mjs\`, before the server. A server on
// stdin and stdout talks to its client on stdout, so pengesa writes on stderr.
// Monitor mode reports attacks there and blocks nothing. To block, set
// mode 'block' and name each detection rule: \`pengesa doctor\` prints the lines.
install({ mode: 'monitor' }, { log: console.error, sinks: [stdoutSink(console.error)] });
`;

export const MCP_PRELOAD_LINES = `import { stdoutSink } from 'pengesa';
import { install } from 'pengesa/node';

install({ mode: 'monitor' }, { log: console.error, sinks: [stdoutSink(console.error)] });`;
