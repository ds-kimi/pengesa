// What the map recognises by name. Data only: adding a driver is one line here.

/** How a detector sees the call: the `on` of `defineDetector`, and `code` for `eval`. */
export type CallKind = 'sql' | 'mongo' | 'shell' | 'file' | 'outbound' | 'code';

/** Packages that give a database handle. The first pattern that matches decides. */
export const DATABASES: ReadonlyArray<[RegExp, 'sql' | 'mongo']> = [
  [/^(mongodb|mongoose|@typegoose\/typegoose|monk|connect-mongo)$/, 'mongo'],
  [
    /^(pg|pg-promise|mysql|mysql2|postgres|better-sqlite3|sqlite3|sqlite|node:sqlite|bun:sqlite|slonik|typeorm|sequelize|sequelize-typescript|knex|kysely|objection|@mikro-orm\/.+|@neondatabase\/serverless|@vercel\/postgres|@libsql\/client|@planetscale\/database|@clickhouse\/client|drizzle-orm|payload)(\/|$)/,
    'sql',
  ],
  // A generated client is a file git ignores, so its import names no file and no package.
  [/prisma/i, 'sql'],
];

/** Methods of a handle that send a query. */
export const QUERY_METHODS: ReadonlySet<string> = new Set(
  `query execute exec run all prepare batch raw unsafe any one none many oneOrNone manyOrNone
  select selectDistinct insert update delete del selectFrom insertInto updateTable deleteFrom
  replaceInto findMany findFirst findUnique findFirstOrThrow findUniqueOrThrow create createMany
  createManyAndReturn updateMany updateManyAndReturn deleteMany upsert count aggregate groupBy
  $queryRaw $queryRawUnsafe $executeRaw $executeRawUnsafe $queryRawTyped $transaction
  find findOne findById findByID findByIdAndUpdate findByIdAndDelete findOneAndUpdate
  findOneAndDelete findOneAndReplace findOneAndUpdate findGlobal updateGlobal insertOne insertMany
  updateOne deleteOne replaceOne bulkWrite countDocuments estimatedDocumentCount distinct exists
  save destroy bulkCreate findAll findByPk findAndCountAll findOrCreate insertGraph where from
  login forgotPassword resetPassword findVersions findVersionByID restoreVersion createVersion
  updateVersion deleteVersions`.split(/\s+/),
);

/** Names no other library uses: enough on their own when the app has such a database. */
export const TELLING_METHODS: ReadonlySet<string> = new Set(
  `findMany findFirst findUnique findFirstOrThrow findUniqueOrThrow createMany updateMany
  deleteMany upsert $queryRaw $queryRawUnsafe $executeRaw $executeRawUnsafe findByIdAndUpdate
  findByIdAndDelete findOneAndUpdate findOneAndDelete countDocuments insertOne updateOne deleteOne
  selectFrom insertInto updateTable deleteFrom findByPk findAndCountAll save`.split(/\s+/),
);

export const SQL_TEXT: RegExp =
  /^\s*(?:select|insert\s+into|update|delete\s+from|with|create|alter|drop|truncate|pragma|call|replace\s+into)\b/i;

const FILES = `readFile readFileSync writeFile writeFileSync appendFile appendFileSync
  createReadStream createWriteStream open openSync opendir readdir readdirSync unlink unlinkSync rm
  rmSync rmdir rmdirSync rename renameSync copyFile copyFileSync cp cpSync truncate symlink
  outputFile outputJson readJson readJSON writeJson writeJSON move remove`.split(/\s+/);

/** Calls that are dangerous by the package they come from; `true` means every function of it. */
export const PACKAGES: ReadonlyArray<[RegExp, CallKind, ReadonlySet<string> | true]> = [
  [/^(node:)?child_process$/, 'shell', true],
  [/^(execa|shelljs|cross-spawn|zx|tinyexec)$/, 'shell', true],
  [/^(node:)?fs(\/promises)?$|^(fs-extra|graceful-fs)$/, 'file', new Set(FILES)],
  [/^(node:)?https?$/, 'outbound', new Set(['request', 'get'])],
  [/^(node:)?(net|tls)$/, 'outbound', new Set(['connect', 'createConnection'])],
  [
    /^(axios|got|ky|node-fetch|cross-fetch|undici|superagent|needle|ofetch|request)$/,
    'outbound',
    true,
  ],
  [/^(node:)?vm$/, 'code', true],
];

/** Functions of the language itself. */
export const GLOBALS: Readonly<Record<string, CallKind>> = {
  fetch: 'outbound',
  eval: 'code',
  Function: 'code',
};

/** Methods of a response that send a file. */
export const SENDS_FILE: ReadonlySet<string> = new Set(['sendFile', 'sendfile', 'download']);
