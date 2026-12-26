import { normalForm } from './segments.ts';

// Files that hold keys or passwords, by the end of their path. A name that is
// often asked for on purpose (`server.pem`, a certificate) is not on it.
const SECRET =
  /\/(\.env(?:\.(?!(?:example|sample|template|dist|defaults)$)[\w-]+){0,3}|id_(?:rsa|dsa|ecdsa|ed25519)|\.npmrc|\.git\/config|\.aws\/credentials)$/i;
// A part of each name above, to leave most texts at once.
const HINT = /\.env|id_|\.npmrc|\.git|\.aws/i;
// `.env::$DATA` is `.env` on Windows, and `.git::$INDEX_ALLOCATION` the folder.
const STREAM = /:[^:/]*:\$\w+(?=\/|$)/g;

// Longer than any name above; what comes before does not matter.
const TAIL = 128;

/**
 * The name of the secret file `path` leads to, in lower case with `/`, or
 * undefined. `.env.example` and its kind are published on purpose. The path
 * is read as `resolve` does: `.env/` and `.env/x/..` are `.env`, and Windows
 * opens the first as it stands.
 */
export function secretName(path: string): string | undefined {
  if (!HINT.test(path)) return undefined;
  const plain = normalForm(path).replace(/\/$/, '').replace(STREAM, '');
  return SECRET.exec(plain.slice(-TAIL))?.[1]?.toLowerCase();
}
