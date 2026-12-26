// Files that hold keys or passwords, by the end of their path. A name that is
// often asked for on purpose (`server.pem`, a certificate) is not on it.
const SECRET =
  /(?:^|[\\/])(\.env(?:\.(?!(?:example|sample|template|dist|defaults)$)[\w-]+){0,3}|id_(?:rsa|dsa|ecdsa|ed25519)|\.npmrc|\.git[\\/]config|\.aws[\\/]credentials)$/i;

// On Windows `.env::$DATA` is another name of the content of `.env`, and
// `.git::$INDEX_ALLOCATION` one of the folder `.git`.
const STREAM = /:(?:\$I30)?:\$(?:DATA|INDEX_ALLOCATION)(?=[\\/]|$)/gi;

// Longer than any name above; what comes before does not matter.
const TAIL = 128;

/**
 * The name of the secret file `path` leads to, in lower case with `/`, or
 * undefined. `.env.example` and its kind are published on purpose.
 */
export function secretName(path: string): string | undefined {
  const tail = path.slice(-TAIL);
  const name = tail.includes('$') ? tail.replace(STREAM, '') : tail;
  return SECRET.exec(name)?.[1]?.toLowerCase().replaceAll('\\', '/');
}
