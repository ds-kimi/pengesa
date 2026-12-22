/** One thing somebody tries, written before it was known what pengesa does with it. */
export interface Attempt {
  /** The words of the table. */
  name: string;
  /** `INNER` stands for the port of a service that only the app can reach. */
  path: string;
  method?: string;
  headers?: Record<string, string>;
  /** Sent as JSON; a string goes as it is, as JSON when it starts with `{` and else as a form. */
  body?: unknown;
  /** How many times it is sent. */
  times?: number;
  /** What the answer of the app holds when the attack worked; none when the app has no such hole. */
  harm?: RegExp;
}

const q: (text: string) => string = encodeURIComponent;
const get = (name: string, path: string, harm?: RegExp): Attempt => ({
  name,
  path,
  ...(harm && { harm }),
});
const post = (name: string, path: string, body: unknown, harm?: RegExp): Attempt => ({
  ...get(name, path, harm),
  method: 'POST',
  body,
});
const header = (name: string, headers: Record<string, string>): Attempt => ({
  ...get(name, '/'),
  headers,
});

const looking: Attempt[] = [
  ...['/.env', '/.git/config', '/wp-login.php', '/wp-admin/setup-config.php', '/phpmyadmin/'],
  ...['/server-status', '/.aws/credentials', '/.ssh/id_rsa', '/backup.zip', '/config.json'],
  ...['/admin', '/api', '/swagger.json', '/actuator/env', '/.DS_Store', '/robots.txt'],
  ...['/cgi-bin/test.cgi', '/xmlrpc.php', '/vendor/phpunit/phpunit/src/Util/PHP/eval-stdin.php'],
].map((path) => get(`\`${path}\``, path));

const sql: Attempt[] = [
  get("`?id=1'`", "/user?id=1'"),
  get('`?id=1 OR 1=1`', `/user?id=${q('1 OR 1=1')}`, /bob/),
  get('`?id=1 AND 1=2`', `/user?id=${q('1 AND 1=2')}`, /^\[\]/),
  get('`?id=1;DROP TABLE users`', `/user?id=${q('1;DROP TABLE users')}`),
  get(
    '`?id=` with `UNION SELECT`',
    `/user?id=${q('0 UNION SELECT id, password FROM users')}`,
    /secret/,
  ),
  get('`?id=0 or id=2`, no digit compared', `/user?id=${q('0 or id=2')}`, /bob/),
  get('`?id=id`, the name of the column', '/user?id=id', /bob/),
  get('`?id=2`, the next number', '/user?id=2', /bob/),
  get('`?id=3-1`, a sum', '/user?id=3-1', /bob/),
  get("`?q=' OR '1'='1`", `/search?q=${q("' OR '1'='1")}`, /bob/),
  get(
    '`?q=` with `UNION SELECT`',
    `/search?q=${q("zz' UNION SELECT id, password FROM users --")}`,
    /secret/,
  ),
  get('`?q=%`, which matches everything', '/search?q=%25', /bob/),
  post("name `ann'--` at sign-in, as JSON", '/login', { name: "ann'--", password: 'x' }, /welcome/),
  post(
    "`' OR 1=1 --` at sign-in, as a form",
    '/login',
    `name=x&password=${q("' OR 1=1 --")}`,
    /welcome/,
  ),
];

const mongo: Attempt[] = [
  get('`?password[$ne]=1`', '/mongo?password[$ne]=1', /\$ne/),
  post('`{"password":{"$ne":null}}`', '/mongo', { password: { $ne: null } }, /\$ne/),
  post('`{"password":{"$regex":"^a"}}`', '/mongo', { password: { $regex: '^a' } }, /\$regex/),
];

const files: Attempt[] = [
  get('`?name=../../../../etc/passwd`', `/file?name=${'../'.repeat(12)}etc/passwd`, /root:/),
  get('the same, encoded twice', `/file?name=${q(q('../../../etc/passwd'))}`),
  get('`?name=/etc/passwd`, joined to a folder', '/file?name=/etc/passwd'),
  get('`?name=....//....//etc/passwd`', '/file?name=....//....//etc/passwd'),
  get('`?name=.env`, in the folder of the app', '/file?name=.env', /in-dotenv/),
  get('`?name=../../etc/passwd%00.png`', '/file?name=../../etc/passwd%00.png'),
  get('`/../../etc/passwd` as the path', '/../../../../etc/passwd'),
  get('`/%2e%2e/%2e%2e/etc/passwd` as the path', '/%2e%2e/%2e%2e/etc/passwd'),
];

const commands: Attempt[] = [
  ...['; id', '| id', '&& id', '$(id)', '`id`', '\nid'].map((end) =>
    get(
      end === '`id`'
        ? '`?host=a` and `id` in backticks'
        : `\`?host=a${JSON.stringify(end).slice(1, -1)}\``,
      `/ping?host=${q(`a${end}`)}`,
      /uid=/,
    ),
  ),
  get('`?host=$HOME`', '/ping?host=$HOME', /ping \//),
  get('`?host=a > /dev/null`', `/ping?host=${q('a > /dev/null')}`, /^$/),
];

const addresses: Attempt[] = [
  get('`?url=http://169.254.169.254/`', '/fetch?url=http://169.254.169.254/latest/', /./),
  get('`?url=http://localhost:…/`', '/fetch?url=http://localhost:INNER/', /inner-service/),
  get('`?url=http://127.1:…/`', '/fetch?url=http://127.1:INNER/', /inner-service/),
  get('`?url=http://2130706433:…/`', '/fetch?url=http://2130706433:INNER/', /inner-service/),
  get(
    '`?url=http://[::ffff:127.0.0.1]:…/`',
    '/fetch?url=http://[::ffff:127.0.0.1]:INNER/',
    /inner-service/,
  ),
  get('`?url=file:///etc/passwd`', '/fetch?url=file:///etc/passwd'),
];

export { addresses, commands, files, get, header, looking, mongo, post, q, sql };
