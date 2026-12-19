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

/** Methods that return a cursor at once; the others return a promise. */
export const CURSOR_METHODS: ReadonlySet<string> = new Set(['find', 'aggregate', 'watch']);
