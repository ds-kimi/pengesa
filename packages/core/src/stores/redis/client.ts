// The Redis commands a store needs, in the two client shapes in use:
// ioredis names them in lower case, node-redis (v4 and later) in camel case.
// Typed structurally so neither client is a dependency.

type Reply<T> = Promise<T>;

export interface IoRedisLike {
  hincrby(key: string, field: string, increment: number): Reply<number | string>;
  hget(key: string, field: string): Reply<string | null>;
  hdel(key: string, field: string): Reply<unknown>;
  pexpire(key: string, ms: number): Reply<unknown>;
  del(key: string): Reply<unknown>;
}

export interface NodeRedisLike {
  hIncrBy(key: string, field: string, increment: number): Reply<number | string>;
  hGet(key: string, field: string): Reply<string | null | undefined>;
  hDel(key: string, field: string): Reply<unknown>;
  pExpire(key: string, ms: number): Reply<unknown>;
  del(key: string): Reply<unknown>;
}

/** A connected ioredis or node-redis client (a cluster client works too). */
export type RedisClient = IoRedisLike | NodeRedisLike;

/** The commands under the ioredis names; a missing field reads as `undefined` or `null`. */
export interface RedisCommands extends Omit<IoRedisLike, 'hget'> {
  hget(key: string, field: string): Reply<string | null | undefined>;
}

/** The commands of either client under one set of names, bound to it. */
export function commandsOf(client: RedisClient): RedisCommands {
  if (!('hIncrBy' in client) || typeof client.hIncrBy !== 'function') return client as IoRedisLike;
  const c = client as NodeRedisLike;
  return {
    hincrby: c.hIncrBy.bind(c),
    hget: c.hGet.bind(c),
    hdel: c.hDel.bind(c),
    pexpire: c.pExpire.bind(c),
    del: c.del.bind(c),
  };
}
