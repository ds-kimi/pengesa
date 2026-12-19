// A Redis stand-in for the store tests, used because Docker is not always
// there. It implements only the commands the stores send, with Redis's
// reply types, and keeps time from a clock the test controls.

type Reply = number | string | null | Error | Reply[];

interface Entry {
  fields: Map<string, string>;
  expiresAt?: number;
}

export class FakeRedis {
  readonly data: Map<string, Entry> = new Map();
  now: () => number = Date.now;

  #entry(key: string, create: boolean): Entry | undefined {
    const entry = this.data.get(key);
    if (entry?.expiresAt !== undefined && entry.expiresAt <= this.now()) this.data.delete(key);
    if (!this.data.has(key) && create) this.data.set(key, { fields: new Map() });
    return this.data.get(key);
  }

  /** Runs one command, as sent on the wire, and returns its reply. */
  exec([name = '', ...args]: string[]): Reply {
    const [key = '', field = '', extra = ''] = args;
    switch (name.toUpperCase()) {
      case 'HINCRBY': {
        const entry = this.#entry(key, true) as Entry;
        const next = Number(entry.fields.get(field) ?? 0) + Number(extra);
        entry.fields.set(field, String(next));
        return next;
      }
      case 'HGET':
        return this.#entry(key, false)?.fields.get(field) ?? null;
      case 'HDEL':
        return this.#entry(key, false)?.fields.delete(field) ? 1 : 0;
      case 'PEXPIRE': {
        const entry = this.#entry(key, false);
        if (entry) entry.expiresAt = this.now() + Number(field);
        return entry ? 1 : 0;
      }
      case 'PTTL': {
        const entry = this.#entry(key, false);
        return entry ? (entry.expiresAt ?? Number.NaN) - this.now() : -2;
      }
      case 'DEL':
        return this.data.delete(key) ? 1 : 0;
      case 'PING':
        return 'PONG';
      default:
        // Connection set-up (CLIENT SETINFO, SELECT, INFO): accepted.
        return 'OK';
    }
  }
}
