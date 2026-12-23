import {
  detectPrismaInjection,
  type PrismaModels,
  prismaCallOperators,
  SINK_RULES,
} from '@pengesa/core';
import { valuesOf } from '../../../context/candidates.ts';
import { markSeen } from '../../../runtime/hooks.ts';
import { checkSink } from '../../check.ts';
import type { PrismaCall } from './raw.ts';

type Described = Record<string, { fields?: ReadonlyArray<{ name: string; type: string }> }>;

interface DataModel {
  models?: Described;
  /** The composite types of MongoDB, which are filtered on like a relation. */
  types?: Described;
}

/** The fields of each model and type with their types, from what Prisma generated into its client. */
export function modelsOf(dataModel: unknown): PrismaModels {
  const { models, types } = (dataModel ?? {}) as DataModel;
  return Object.fromEntries(
    Object.entries({ ...types, ...models }).map(([model, { fields = [] }]) => [
      model,
      Object.fromEntries(fields.map(({ name, type }) => [name, type])),
    ]),
  );
}

/**
 * Checks the filters of a call on a model, whichever method it is:
 * `findUnique` and `update` take operators too, beside the unique field.
 * Returns the error to raise instead of making the call, else undefined.
 */
export function checkWhere(
  call: PrismaCall,
  hook: string,
  models: PrismaModels,
): Error | undefined {
  const { model, clientMethod } = call;
  const operators = typeof model === 'string' ? prismaCallOperators(call.args, model, models) : [];
  // Nothing the request holds can matter, read or not.
  if (!operators.length) {
    markSeen(hook);
    return undefined;
  }
  return checkSink({
    hook,
    what: `${String(clientMethod)} ran`,
    detect(context) {
      const found = detectPrismaInjection(operators, valuesOf(context));
      if (!found) return undefined;
      const { source, key, value } = found.value;
      const candidate = { text: value, source, key, original: value };
      const reason = `NoSQL injection in ${String(clientMethod)}: ${found.reason}`;
      return { rule: SINK_RULES.nosqli, match: { reason, candidate }, unsure: found.unsure };
    },
  });
}
