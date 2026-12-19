// The words every place uses about the project: README, package
// description, social preview, press kit. Change them here and run
// `pnpm media`. `tests/media.test.ts` holds the package description to the
// one sentence; the README and docs/press.md quote it word for word.

export const SLOGAN = 'Stops attacks at the dangerous call.';

export const ONE_SENTENCE =
  'pengesa is a security layer that runs inside your web app and stops attacks at the dangerous call, with no account and no external service.';

export const THREE_SENTENCES = [
  ONE_SENTENCE,
  'It watches the calls an attack needs (SQL and NoSQL queries, shell commands, file paths, outbound requests) and blocks one only when a value from the request changes what the call does.',
  'It sets up with one command for Next.js, Express, Fastify and Hono, starts in monitor mode, and is open source under Apache-2.0.',
].join(' ');

export const FRAMEWORKS = ['Next.js', 'Express', 'Fastify', 'Hono'];
