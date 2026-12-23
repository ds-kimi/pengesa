// The words every place uses about the project: README, package
// description, social preview, press kit. Change them here and run
// `pnpm media`. `tests/media.test.ts` holds the package description to the
// one sentence; the README and docs/press.md quote it word for word.

export const SLOGAN = 'Stops attacks at the dangerous call.';

/**
 * Beside the slogan, never instead of it: each has one use. docs/press.md
 * lists them, and tests/brand.test.ts compares the two.
 */
export const LINES = {
  name: { text: 'A wall with a door in it.', use: 'Pictures with almost no words' },
  how: {
    text: 'Blocks a call only when a value from the request changes what it does.',
    use: 'Banners and talks for developers',
  },
  start: { text: 'Starts by watching. Blocks when you say so.', use: 'Setting it up' },
  place: { text: 'Inside your app. No account, no outside service.', use: 'Ads and small places' },
  forge: {
    text: 'Checks for your app alone, kept only when their tests pass.',
    use: '`pengesa forge`',
  },
};

export const ONE_SENTENCE =
  'pengesa is a security layer that runs inside your web app and stops attacks at the dangerous call, with no account and no external service.';

export const THREE_SENTENCES = [
  ONE_SENTENCE,
  'It watches the calls an attack needs (SQL and NoSQL queries, shell commands, file paths, outbound requests) and blocks one only when a value from the request changes what the call does.',
  'It sets up with one command for Next.js, Express, Fastify and Hono, starts in monitor mode, and is open source under Apache-2.0.',
].join(' ');

export const FRAMEWORKS = ['Next.js', 'Express', 'Fastify', 'Hono'];
