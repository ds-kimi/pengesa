import type { PrismaModels, SqlDialect } from '@pengesa/core';
import { markHook } from '../../../runtime/hooks.ts';
import { getRuntime } from '../../../runtime/runtime.ts';
import { handOn } from '../../memory/handed.ts';
import { type AnyMethod, isPatched, standIn } from '../../patched.ts';
import { checkSql } from '../../sql.ts';
import { checkFilters } from '../mongodb/check.ts';
import { checkWhere, modelsOf } from './filter.ts';
import { type PrismaCall, rawDocuments, rawQuery } from './raw.ts';

const HOOK = 'guard:prisma';
// Its own name in the report: on a database with no dialect here, no call is compared as SQL.
const FILTERS_HOOK = 'guard:prisma-filters';

const DIALECTS: Readonly<Record<string, SqlDialect | undefined>> = {
  postgresql: 'postgres',
  postgres: 'postgres',
  cockroachdb: 'postgres',
  mysql: 'mysql',
  sqlite: 'sqlite',
};

interface Prisma {
  $transaction?: unknown;
  $queryRawUnsafe?: unknown;
  _activeProvider?: unknown;
  _originalClient?: Prisma;
  _request?: unknown;
  _runtimeDataModel?: unknown;
}

/** What is known of the client a call goes through. */
interface Known {
  dialect: SqlDialect | undefined;
  hook: string;
  models: PrismaModels;
}

/** True for a Prisma client, one made with `$extends` included. */
export function isPrisma(db: object): boolean {
  const { $transaction, $queryRawUnsafe, _activeProvider } = db as Prisma;
  if (typeof $transaction !== 'function') return false;
  return typeof _activeProvider === 'string' || typeof $queryRawUnsafe === 'function';
}

interface Verdict {
  blocked?: Error | undefined;
  /** To call once Prisma has answered. */
  done?: () => void;
}

function verdictOn(call: PrismaCall, { dialect, hook, models }: Known): Verdict {
  const documents = rawDocuments(call);
  if (documents) return { blocked: checkFilters([hook], String(call.clientMethod), documents) };
  if (call.model !== undefined) return { blocked: checkWhere(call, hook, models) };
  const query = dialect && rawQuery(call, dialect);
  if (!query) return {};
  const blocked = checkSql(query.sql, hook, { dialect, first: true }, query.values);
  return blocked ? { blocked } : { done: handOn(query) };
}

/**
 * Wraps the method every call of a client ends in: of its models, its raw
 * queries, its transactions and the clients `$extends` makes of it. A block
 * is a rejected promise, as Prisma reports its own errors.
 */
function wrapRequest(original: AnyMethod, known: Known): AnyMethod {
  return standIn(function request(this: unknown, ...args: unknown[]) {
    let verdict: Verdict = {};
    try {
      verdict = verdictOn((args[0] ?? {}) as PrismaCall, known);
    } catch (error) {
      getRuntime()?.onError(error);
    }
    const { blocked, done } = verdict;
    if (blocked) return Promise.reject(blocked);
    try {
      const answer = original.apply(this, args);
      if (done) Promise.resolve(answer).then(done, done);
      return answer;
    } catch (error) {
      done?.();
      throw error;
    }
  }, original);
}

/**
 * `guard()` for a Prisma client. Its class is generated for each
 * application and there is no driver to find on disk, so the method is
 * replaced on the client given, which those of `$extends` inherit from.
 */
export function guardPrisma(db: object): void {
  const client = (db as Prisma)._originalClient ?? (db as Prisma);
  const { _request: original, _activeProvider: provider } = client;
  if (typeof original !== 'function')
    throw new Error('guard(): this version of Prisma is not known; its queries are not checked.');
  const dialect = DIALECTS[String(provider)];
  if (isPatched(original)) return;
  const hook = dialect ? HOOK : FILTERS_HOOK;
  const models = modelsOf(client._runtimeDataModel);
  const value = wrapRequest(original as AnyMethod, { dialect, hook, models });
  Object.defineProperty(client, '_request', { value, configurable: true, writable: true });
  markHook(hook, 'installed');
  if (!dialect && provider !== 'mongodb')
    throw new Error(`guard(): the raw queries of Prisma on ${provider} are not checked.`);
}
