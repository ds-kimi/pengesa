import { type FieldOperator, type PrismaModels, prismaOperators } from './operators.ts';

/** Arguments are not a document: past this depth they are not read. */
const MAX_DEPTH = 16;

const FILTERS: ReadonlySet<string> = new Set(['where', 'having', 'cursor']);
const READS: ReadonlySet<string> = new Set(['select', 'include']);
const WRITES: ReadonlySet<string> = new Set(['data', 'create', 'update']);
/** What a write does to the rows of a relation that a filter picks. */
const PICKS: ReadonlySet<string> = new Set([
  ...['connect', 'disconnect', 'delete', 'deleteMany', 'set'],
]);

type Entry = [key: string, value: object];

/** What `read` finds in the fields of `node` that hold something; a list of rows to create has none. */
function each(node: unknown, read: (...entry: Entry) => FieldOperator[]): FieldOperator[] {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return [];
  return Object.entries(node).flatMap(([key, value]) =>
    value && typeof value === 'object' ? read(key, value) : [],
  );
}

/** The model a field of `model` leads to, or undefined for a field that is no relation. */
function modelOf(field: string, model: string, models: PrismaModels): string | undefined {
  const fields = Object.hasOwn(models, model) ? models[model] : undefined;
  const type = fields && Object.hasOwn(fields, field) ? fields[field] : undefined;
  return type !== undefined && Object.hasOwn(models, type) ? type : undefined;
}

/** The operators in the filters of a write on `model`: `{ posts: { deleteMany: { title } } }`. */
function inWrite(data: unknown, model: string, models: PrismaModels, depth: number) {
  if (depth > MAX_DEPTH) return [];
  return each(data, (field, writes) => {
    const to = modelOf(field, model, models);
    if (to === undefined) return [];
    return each(writes, (write, value) => {
      if (PICKS.has(write)) return prismaOperators(value, to, models);
      return (Array.isArray(value) ? value : [value]).flatMap((one): FieldOperator[] => [
        ...prismaCallOperators(one, to, models, depth + 1),
        ...inWrite(one, to, models, depth + 1),
      ]);
    });
  });
}

/**
 * The operators on text fields in every filter of a call on `model`: its
 * own, those on the relations it reads (`include: { posts: { where } }`),
 * and those that pick the rows a nested write changes or connects.
 */
export function prismaCallOperators(
  args: unknown,
  model: string,
  models: PrismaModels,
  depth = 0,
): FieldOperator[] {
  if (depth > MAX_DEPTH) return [];
  return each(args, (key, value) => {
    if (FILTERS.has(key)) return prismaOperators(value, model, models);
    if (WRITES.has(key)) return inWrite(value, model, models, depth + 1);
    if (!READS.has(key)) return [];
    return each(value, (field, read) => {
      const to = field === '_count' ? model : modelOf(field, model, models);
      return to === undefined ? [] : prismaCallOperators(read, to, models, depth + 1);
    });
  });
}
