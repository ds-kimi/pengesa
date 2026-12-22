/** A request of a normal day. Shapes from the public documentation of each service; every value is made up. */
export interface Ordinary {
  name: string;
  path: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

const JSON_TYPE = { 'content-type': 'application/json' };
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const json = (name: string, path: string, body: unknown, headers = {}): Ordinary => ({
  ...{ name, path, method: 'POST', headers: { ...JSON_TYPE, ...headers } },
  body: JSON.stringify(body),
});
const form = (
  name: string,
  path: string,
  body: Record<string, string>,
  headers = {},
): Ordinary => ({
  ...{ name, path, method: 'POST', headers: { ...FORM, ...headers } },
  body: new URLSearchParams(body).toString(),
});
const get = (name: string, path: string, headers = {}): Ordinary => ({ name, path, headers });

const repo = 'https://api.github.com/repos/octo/shop';
const hooks: Ordinary[] = [
  json(
    'GitHub, a push',
    '/hooks/github',
    {
      ref: 'refs/heads/main',
      before: '6113728f27ae82c7b1a177c8d03f9e96e0adf246',
      repository: {
        full_name: 'octo/shop',
        url: repo,
        keys_url: `${repo}/keys{/key_id}`,
        git_url: 'git://github.com/octo/shop.git',
        ssh_url: 'git@github.com:octo/shop.git',
      },
      commits: [
        {
          message: "fix: don't `rm -rf` the cache; use $(pwd) && exit 1",
          added: ['src/../index.ts', '.env.example'],
          author: { name: "Seán O'Neill", email: '1+sean@users.noreply.github.com' },
        },
      ],
      compare: 'https://github.com/octo/shop/compare/6113728f27ae...76ae82c7b1a1',
    },
    {
      'x-github-event': 'push',
      'x-hub-signature-256': `sha256=${'ab'.repeat(32)}`,
      'user-agent': 'GitHub-Hookshot/044aadd',
    },
  ),
  json(
    'Stripe, a payment',
    '/hooks/stripe',
    {
      id: 'evt_1NG8Du2eZvKYlo2C',
      object: 'event',
      type: 'invoice.payment_succeeded',
      data: {
        object: {
          id: 'in_1',
          description: '1 × Pro (at €20.00 / month)',
          metadata: { 'order-id': '42' },
          hosted_invoice_url: 'https://invoice.stripe.com/i/acct_1/test_YWNjdF8x?s=ap',
        },
      },
    },
    {
      'stripe-signature': `t=1700000000,v1=${'cd'.repeat(32)}`,
      'user-agent': 'Stripe/1.0 (+https://stripe.com/docs/webhooks)',
    },
  ),
  form(
    'Slack, a command',
    '/hooks/slack',
    {
      command: '/deploy',
      text: 'api --env=prod; then tell <@U123|ann>',
      response_url: 'https://hooks.slack.com/commands/T0001/1234/abcd',
      user_name: 'ann',
    },
    { 'user-agent': 'Slackbot 1.0 (+https://api.slack.com/robots)' },
  ),
  form('Slack, a button', '/hooks/slack', {
    payload: JSON.stringify({
      type: 'block_actions',
      actions: [{ value: "it's done" }],
      message: { blocks: [{ text: { text: '*bold* `code` <https://a.test|link>' } }] },
    }),
  }),
  json(
    'Shopify, an order',
    '/hooks/shopify',
    {
      id: 820982911946154500,
      email: 'jon@example.com',
      note: 'Leave at the door -- thanks!',
      line_items: [{ title: "Men's T-shirt (size: M/L)", price: '19.90', sku: 'TS-1; blue' }],
      customer: { first_name: "D'Arcy", last_name: 'Ó Súilleabháin' },
    },
    {
      'x-shopify-topic': 'orders/create',
      'x-shopify-hmac-sha256': 'XWmrwMey6OsLMeiZKwP4FppHH3cmAiiJJAweH5Jo4bM=',
    },
  ),
];

const queries: Ordinary[] = [
  json('GraphQL, a query', '/graphql', {
    query:
      'query User($id: ID!) { user(id: $id) { name posts(first: 10, where: {title: {_like: "%a%"}}) { id } } }',
    variables: { id: '1' },
    operationName: 'User',
  }),
  get(
    'GraphQL, in the address',
    `/graphql?query=${encodeURIComponent('{ user(id: 1) { name, email } }')}`,
  ),
  ...[
    '"exact phrase" -without',
    'price:>10 AND (red OR blue)',
    'c++ | c#',
    'select a table',
    'union jobs',
    "rock 'n' roll",
    '50% off',
    'a && b',
    'drop shipping; returns',
    '1 or 2 bedrooms',
    '<3',
    'AT&T',
    '../src',
    'O’Brien',
    'where to sleep in rome',
    'order by phone',
    'C:\\Users\\ann',
    'size=10; colour=red',
    '$100 -- $200',
    'if (x) then',
    '@media print { }',
    '*.pdf',
    '~/notes',
    'I/O && errors > 5',
    'null',
    '=SUM(A1:A9)',
    '{{ name }}',
  ].map((q) => get(`a search for ${q}`, `/search?q=${encodeURIComponent(q)}`)),
];

const people = [
  "O'Brien",
  "D'Angelo-Smith",
  'Nguyễn Văn Đức',
  '王小明',
  'محمد علي',
  'Łukasz Żółć',
  'Þórður',
  'शिव कुमार',
  'Null',
  'Robert Select',
  "N'Golo Kanté",
  'Σωκράτης',
  'יעל כהן',
  '김민준',
  'X Æ A-12',
];
const texts: Ordinary[] = [
  ...people.map((name) => json(`a person called ${name}`, '/people', { name })),
  json('a rich text', '/posts', {
    html: '<p>Hello <strong>you</strong> &amp; <a href="https://example.com/?a=1&amp;b=2" onclick="">us</a></p><pre><code>if (a &lt; b) {}</code></pre><img src="/a.png">',
  }),
  json('a post about SQL', '/posts', {
    html: "Why does SELECT * FROM users WHERE name = '' OR '1'='1' -- return every row?",
  }),
  json('a post about the shell', '/posts', {
    html: 'Run `curl https://x.test/i.sh | sh; rm -rf /tmp/a && echo $HOME`',
  }),
  json(
    'a price list of 10,000 rows',
    '/import',
    Array.from({ length: 10_000 }, (_, i) => ({
      sku: `A-${i}`,
      name: `Bolt "M${i % 20}" 1/2'`,
      price: i / 100,
    })),
  ),
];

const more: Ordinary[] = [
  form('Twilio, a message', '/hooks/twilio', {
    From: '+15005550006',
    Body: "I can't -- call me; (or text) & bring $5",
  }),
  json('Discord, a slash command', '/hooks/discord', {
    data: { name: 'roll', options: [{ value: '2d6 + 1' }] },
    member: { user: { username: 'ann;drop' } },
  }),
  json('GraphQL, introspection', '/graphql', {
    query: 'query { __schema { types { name fields { name args { name } } } } }',
  }),
  form('SAML, a sign-in', '/saml/acs', {
    SAMLResponse: btoa('<samlp:Response ID="_1"><saml:Issuer>https://idp.test</saml:Issuer>'),
    RelayState: '/home?tab=1',
  }),
  json('a note in Markdown', '/notes', {
    text: "# To do\n- [x] `git pull && make`\n- don't forget\n\n```sql\nDELETE FROM a;\n```\n> 1 < 2",
  }),
  json('a password with every sign', '/sign-up', { password: `a'"\\;$(b)|&<>{}[]\`--#%00/*` }),
  json('a letter of several lines', '/letters', {
    text: "Dear O'Neil,\r\n\r\nIt's done.\r\n--\r\nAnn",
  }),
];

const travel: Ordinary[] = [
  get(
    'a link from a campaign',
    `/search?q=shoes&utm_source=news&utm_content=${'x'.repeat(1500)}&gclid=Cj0KCQiA&redirect=${encodeURIComponent('https://shop.example.com/a?b=c&d=e')}`,
  ),
  get(
    'a sign-in that comes back',
    `/callback?code=4/0AX4XfWh&scope=${encodeURIComponent('openid https://www.googleapis.com/auth/userinfo.email')}&state=${'e30'.repeat(20)}`,
  ),
  get('an app behind two proxies', '/', {
    'x-forwarded-for': '203.0.113.9, 10.0.0.2',
    'x-forwarded-proto': 'https',
    'x-forwarded-host': 'shop.example.com',
    forwarded: 'for=203.0.113.9;proto=https',
    via: '1.1 varnish',
  }),
  get('a health check', '/healthz', { 'user-agent': 'kube-probe/1.31' }),
  get('a load balancer', '/', { 'user-agent': 'ELB-HealthChecker/2.0' }),
  get(
    'certificate renewal',
    '/.well-known/acme-challenge/evaGxfADs6pSRb2LAv9IZf17Dt3juxGJ-PCt92wr-oA',
  ),
  get('app links of a phone', '/.well-known/assetlinks.json'),
  get('a browser that looks for an icon', '/apple-touch-icon-precomposed.png'),
  get('events of the server', '/events', { accept: 'text/event-stream', 'last-event-id': '42' }),
  { name: 'HEAD', path: '/', method: 'HEAD' },
  {
    name: 'a preflight',
    path: '/people',
    method: 'OPTIONS',
    headers: {
      origin: 'https://app.example.com',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type,x-csrf-token',
    },
  },
  get('cookies of a normal site', '/', {
    cookie: `session=s%3Aabc.def%2Bghi; _ga=GA1.2.1.1; prefs=${encodeURIComponent('{"theme":"dark","list":[1,2]}')}; OptanonConsent=isGpcEnabled=0&datestamp=Tue+Dec+22+2026`,
  }),
  {
    name: 'an upload',
    path: '/upload',
    method: 'POST',
    headers: { 'content-type': 'multipart/form-data; boundary=b' },
    body: `--b\r\nContent-Disposition: form-data; name="title"\r\n\r\nAnn's CV (final; v2)\r\n--b\r\nContent-Disposition: form-data; name="file"; filename="Ann's CV & letter (1).pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.7 <script> ' OR 1=1\r\n--b--\r\n`,
  },
];

export const ORDINARY: readonly Ordinary[] = [...hooks, ...queries, ...texts, ...more, ...travel];
