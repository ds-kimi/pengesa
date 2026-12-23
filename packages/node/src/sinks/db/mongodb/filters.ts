// Which arguments of each `Collection` method hold a filter, a pipeline or
// an update. Documents to store (`insertOne`, the replacement of
// `replaceOne`) are left out: a `$` key in stored data is not an operator.
// https://www.mongodb.com/docs/drivers/node/current/
export const FILTER_ARGUMENTS: Readonly<Record<string, readonly number[]>> = {
  find: [0],
  findOne: [0],
  findOneAndDelete: [0],
  findOneAndReplace: [0],
  findOneAndUpdate: [0, 1],
  updateOne: [0, 1],
  updateMany: [0, 1],
  replaceOne: [0],
  deleteOne: [0],
  deleteMany: [0],
  countDocuments: [0],
  count: [0],
  distinct: [1],
  aggregate: [0],
  watch: [0],
  bulkWrite: [0],
};

/** The same for the methods of a `Db`. */
export const DB_ARGUMENTS: Readonly<Record<string, readonly number[]>> = {
  aggregate: [0],
  watch: [0],
  command: [0],
  runCursorCommand: [0],
};

/** The same for the methods of a `MongoClient`. */
export const CLIENT_ARGUMENTS: Readonly<Record<string, readonly number[]>> = {
  bulkWrite: [0],
  watch: [0],
};

/** Methods that return a cursor at once; the others return a promise. */
export const CURSOR_METHODS: ReadonlySet<string> = new Set([
  'find',
  'aggregate',
  'watch',
  'runCursorCommand',
]);

/**
 * One write of a bulk without the document it stores, in the shape of a
 * collection (`{ insertOne: { document } }`) or of a client (`{ name, document }`).
 * `insertMany` hands its documents to `bulkWrite` too.
 */
export function withoutDocument(write: unknown): unknown {
  if (!write || typeof write !== 'object') return write;
  const { insertOne, document, replacement, replaceOne, ...rest } = write as Record<
    string,
    unknown
  >;
  return replaceOne ? { ...rest, replaceOne: withoutDocument(replaceOne) } : rest;
}

/** Everything in `args` that can hold an operator, `arrayFilters` of the options included. */
export function filtersIn(args: readonly unknown[], positions: readonly number[]): unknown[] {
  const options = args[positions.length] as { arrayFilters?: unknown } | null | undefined;
  return [...positions.map((at) => args[at]), options?.arrayFilters].filter(
    (arg) => arg && typeof arg === 'object',
  );
}
