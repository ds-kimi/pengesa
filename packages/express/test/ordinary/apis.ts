import type { Ordinary } from './requests.ts';

const get = (name: string, path: string, headers = {}): Ordinary => ({ name, path, headers });
const json = (name: string, body: unknown): Ordinary => ({
  ...{ name, path: '/api', method: 'POST', body: JSON.stringify(body) },
  headers: { 'content-type': 'application/json' },
});
const query = (values: Record<string, string>) => new URLSearchParams(values).toString();

/** Ways to ask that public standards and common tools have, close to what a rule looks for. */
export const APIS: Ordinary[] = [
  get(
    'OData',
    `/odata/Products?${query({ $filter: "Price gt 20 and Name eq 'Milk'", $orderby: 'Price desc', $top: '5', $select: 'Id,Name' })}`,
  ),
  get(
    'JSON:API',
    `/articles?${query({ include: 'author,comments.author', 'fields[articles]': 'title,body', sort: '-created,title', 'page[number]': '2', 'filter[name][like]': 'a%' })}`,
  ),
  get(
    'the search of GitHub',
    `/search?${query({ q: 'is:open label:"good first issue" -author:app/bot in:title,body' })}`,
  ),
  get(
    'the way back from a sign-in with Google',
    `/callback?${query({ state: 'eyJuZXh0IjoiL2EifQ==', code: '4/0AeanS0b-x_Y', scope: 'email profile https://www.googleapis.com/auth/userinfo.email openid', authuser: '0', prompt: 'consent' })}`,
  ),
  get('a page to go back to', `/login?${query({ next: '/orders?status=open&page=2#last' })}`),
  get(
    'a link from a newsletter',
    `/?${query({ utm_source: 'news', utm_campaign: "Mother's Day -50%", fbclid: 'IwAR0-x_y', gclid: 'Cj0KCQiA' })}`,
  ),
  get('cookies of a consent banner', '/', {
    cookie:
      '_ga=GA1.1.123.456; OptanonConsent=isGpcEnabled=0&datestamp=Tue+Dec+22+2026&groups=C0001%3A1%2CC0002%3A0; _gcl_au=1.1.1; prefs={%22a%22:[1,2]}',
  }),
  get('a map', `/tiles?${query({ bbox: '-5.1,41.3,9.6,51.1', center: '48.85,2.35', z: '12' })}`),
  get(
    'a telephone and a price',
    `/?${query({ tel: '+33 (0)6 12-34-56-78', price: '10..20', size: '10x20x30' })}`,
  ),
  json('a search of Elasticsearch', {
    query: {
      bool: {
        must: [{ match: { title: 'fish & chips' } }],
        filter: [{ range: { price: { gte: 1 } } }],
      },
    },
    sort: [{ created: 'desc' }, '_score'],
  }),
  json('a schema and a manifest', {
    $schema: 'https://json.schemastore.org/package',
    $defs: { a: { $ref: '#/$defs/b' } },
    scripts: { build: 'rm -rf dist && tsc -p . || exit 1', clean: 'find . -name "*.js" -delete' },
  }),
  json('a report of a browser', {
    'csp-report': {
      'document-uri': 'http://localhost:3000/',
      'violated-directive': "script-src 'self' 'unsafe-inline'",
      'blocked-uri': 'inline',
      'script-sample': "alert('x')",
    },
  }),
  json('a trace of an error', {
    message: "Cannot read properties of undefined (reading 'id')",
    stack:
      'TypeError: x\n    at ../../node_modules/a/index.js:1:2\n    at C:\\Users\\ann\\app\\server.js:3:4',
  }),
  json('a chat with a model', {
    messages: [
      { role: 'system', content: 'You are {{persona}}. Answer in <b>HTML</b>.' },
      {
        role: 'user',
        content: 'Explain `SELECT * FROM users WHERE id = 1 OR 1=1; --` and $(whoami)',
      },
    ],
  }),
];
