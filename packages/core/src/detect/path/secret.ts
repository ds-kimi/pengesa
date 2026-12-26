import { withoutDrive } from './reading/drive.ts';
import { normalForm, separatorsOf } from './segments.ts';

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
 * The names of the secret files `path` leads to, in lower case with `/`: one
 * for each way to cut it, since only the system knows which one holds. `.env.example` and its kind are published on purpose. The path
 * is read as `resolve` does: `.env/` and `.env/x/..` are `.env`, and Windows
 * opens the first as it stands.
 */
export function secretNames(path: string): string[] {
  if (!HINT.test(path)) return [];
  return separatorsOf(path).flatMap((cut) => {
    const plain = normalForm(withoutDrive(path), cut).replace(/\/$/, '').replace(STREAM, '');
    const name = SECRET.exec(plain.slice(-TAIL))?.[1];
    return name ? [name.toLowerCase()] : [];
  });
}

/** The name of a secret file `path` leads to, or undefined. */
export function secretName(path: string): string | undefined {
  return secretNames(path)[0];
}
