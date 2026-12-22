import { describe, expect, it } from 'vitest';
import { cases, check } from './app.ts';

/** Checks one detector written on the spot, called `d`. */
const prove = (detector: string, attacks: object[], normal: object[]) =>
  check({ 'd.ts': detector, 'd.cases.ts': cases('d', attacks, normal) });

const get = (url: string, call?: object) => ({
  name: url,
  request: { url },
  ...(call && { call }),
});
const five = (make: (n: number) => object) => [1, 2, 3, 4, 5].map(make);

describe('forge check, for each kind of detector', () => {
  it('request: a body given as an object is sent as JSON', async () => {
    const detector = `import { neverFromClient } from 'pengesa';
export default neverFromClient({ id: 'app.price', routes: ['POST /orders'], fields: ['price'] });`;
    const order = (body: object) => ({
      ...{ name: JSON.stringify(body), request: { method: 'post', url: '/orders', body } },
    });
    const attacks = [order({ price: 1 }), order({ items: [{ price: 0 }] })];
    const found = await prove(
      detector,
      attacks,
      five((n) => order({ items: [{ id: n }] })),
    );
    expect(found.json.detectors).toMatchObject([{ verdict: 'proved', onlyHere: 2 }]);
  });

  it('request: a user is not known yet, whatever the case says', async () => {
    const detector = `import { defineDetector } from 'pengesa';
export default defineDetector({ id: 'app.d', on: 'request', why: 'x',
  check: ({ user }) => (user === 'eve' ? { reason: 'eve' } : undefined) });`;
    const by = (user: string, n: number) => ({ ...get(`/a?n=${n}`), name: `${user} ${n}`, user });
    const found = await prove(
      detector,
      [by('eve', 1), by('eve', 2)],
      five((n) => by('ann', n)),
    );
    expect(found.verdicts).toEqual({ 'app.d': 'rejected' });
  });

  it('outbound: a public host is only seen by the detector, an inside one by both', async () => {
    const detector = `import { onlyHosts } from 'pengesa';
export default onlyHosts({ id: 'app.hosts', routes: ['GET /preview'], hosts: ['img.test'] });`;
    const to = (host: string) => get(`/preview?u=http://${host}/`, { host, port: 80 });
    const normal = five((n) => get(`/preview?n=${n}`, { host: 'IMG.test', port: 443 }));
    const inside = [to('127.0.0.1'), to('169.254.169.254')];
    expect(await prove(detector, inside, normal)).toMatchObject({
      verdicts: { 'app.hosts': 'redundant' },
      reasons: expect.stringContaining('ssrf'),
    });
    const outside = await prove(detector, [...inside, to('evil.test')], normal);
    expect(outside.json.detectors).toMatchObject([{ verdict: 'proved', onlyHere: 1 }]);
  });

  it('file: knows a climbing path from the file that is opened in the end', async () => {
    const detector = `import { onlyFiles } from 'pengesa';
export default onlyFiles({ id: 'app.files', routes: ['GET /file'], read: ['/srv/docs'] });`;
    const open = (name: string, path: string) =>
      get(`/file?name=${encodeURIComponent(name)}`, { path });
    const normal = five((n) => open(`${n}.txt`, `/srv/docs/${n}.txt`));
    const climbing = [
      open('../../etc/passwd', '/etc/passwd'),
      open('../../../etc/shadow', '/srv/docs/../../../etc/shadow'),
    ];
    expect(await prove(detector, climbing, normal)).toMatchObject({
      verdicts: { 'app.files': 'redundant' },
      reasons: expect.stringContaining('path'),
    });
    const named = await prove(detector, [...climbing, open('payroll', '/srv/payroll')], normal);
    expect(named.json.detectors).toMatchObject([{ verdict: 'proved', onlyHere: 1 }]);
  });

  it('shell: a line, and a program with arguments', async () => {
    const detector = `import { defineDetector } from 'pengesa';
export default defineDetector({
  id: 'app.convert', on: 'shell', routes: ['GET /convert'], why: 'Only convert runs here',
  check: ({ call }) => call.shell || call.command !== 'convert' ? { reason: 'not convert' } : null,
});`;
    const normal = five((n) => get(`/convert?n=${n}`, { command: 'convert', args: [`${n}.png`] }));
    const attacks = [
      get('/convert?n=a%3Brm%20-rf%20b', { command: 'convert a;rm -rf b' }),
      get('/convert?n=2', { command: 'rm', args: ['2.png'] }),
    ];
    const found = await prove(detector, attacks, normal);
    expect(found.json.detectors).toMatchObject([{ verdict: 'proved', attacks: 2, onlyHere: 1 }]);
  });

  it('mongo: the filter', async () => {
    const detector = `import { defineDetector } from 'pengesa';
export default defineDetector({
  id: 'app.notes', on: 'mongo', routes: ['POST /notes'], why: 'A note belongs to one user',
  check({ call, user }) {
    const { owner } = Object(call.filter);
    return owner === user ? undefined : { reason: 'no owner in the filter' };
  },
});`;
    const find = (name: string, body: object, filter: object) => ({
      ...{ name, user: 'ann', request: { method: 'POST', url: '/notes', body } },
      call: { collection: 'notes', method: 'find', filter },
    });
    const injected = { id: { $ne: null } };
    const attacks = [find('an operator', injected, injected), find('an id', { id: 2 }, { id: 2 })];
    const normal = five((id) => find(`note ${id}`, { id }, { id, owner: 'ann' }));
    const found = await prove(detector, attacks, normal);
    expect(found.json.detectors).toMatchObject([{ verdict: 'proved', attacks: 2, onlyHere: 1 }]);
  });

  it('sql in a job, where no built-in rule has a request to look at', async () => {
    const detector = `import { onlyQueries } from 'pengesa';
export default onlyQueries({
  id: 'app.digest', routes: ['JOB /digest'], jobs: true,
  shapes: ['SELECT * FROM events WHERE actor = $1'],
});`;
    const run = (name: string, actor: string, job = 'digest') => ({
      ...{ name, job, call: { text: `SELECT * FROM events WHERE actor = '${actor}'` } },
    });
    const attacks = [run('all', "x' OR '1'='1"), run('union', "x' UNION SELECT * FROM users --")];
    const found = await prove(
      detector,
      attacks,
      five((n) => run(`user ${n}`, `user${n}`)),
    );
    expect(found.json.detectors).toMatchObject([{ verdict: 'proved', onlyHere: 2, normal: 5 }]);
  });

  it('an unsure detector is proved, and makes no other one redundant', async () => {
    const trap = (id: string) => `import { trap } from 'pengesa';
export default trap({ id: '${id}', paths: ['/admin-old', '/backup-2024'] });`;
    const attacks = [get('/admin-old'), get('/backup-2024')];
    const normal = five((n) => get(`/p/${n}`));
    const found = await check({
      ...{ 'a.ts': trap('app.trap'), 'a.cases.ts': cases('a', attacks, normal) },
      ...{ 'b.ts': trap('app.trap-too'), 'b.cases.ts': cases('b', attacks, normal) },
    });
    expect(found.verdicts).toEqual({ 'app.trap': 'proved', 'app.trap-too': 'proved' });
  });
});
