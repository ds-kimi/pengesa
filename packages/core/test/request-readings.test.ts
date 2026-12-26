import { describe, expect, it } from 'vitest';
import { buildCandidates, normalizeRequest } from '../src/index.ts';

// What real parsers make of a request, each line checked against the parser it names.

const PAY = "x' OR 1=1 --";
const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const utf16 = (text: string) => [...text].map((c) => `${c}\0`).join('');

/** Every text a sink would look for, for one body or one target. */
function texts(type: string, body: string | Uint8Array, url = '/', cookie = ''): string[] {
  const headers = { 'content-type': type, cookie };
  const sent = typeof body === 'string' ? new TextEncoder().encode(body) : body;
  const { values } = normalizeRequest({ method: 'POST', url, headers, body: sent });
  return buildCandidates(values).map(({ text }) => text);
}

const FIELD = 'Content-Disposition: form-data; name="a"';
const part = (head: string, value: string, boundary = 'b') =>
  `--${boundary}\r\n${head}\r\n\r\n${value}\r\n--${boundary}--\r\n`;
const MULTI = 'multipart/form-data; boundary=b';
/** `PAY` in the escapes of `filename*`. */
const ESCAPED = 'x%27%20OR%201=1%20--';
const FORM = 'application/x-www-form-urlencoded';

describe('multipart, as busboy and undici read it', () => {
  const inName = `${FIELD.slice(0, -1)}; filename=z"`;
  const otherHeader = `X-Content-Disposition: x; filename=q\r\n${FIELD}`;
  const twice = `${FIELD}\r\n${FIELD}; filename="q"`;
  const encoded = `${FIELD}\r\nContent-Transfer-Encoding: base64`;
  const folded = btoa(PAY).replace(/(.{3})/g, '$1\r\n');
  it.each<[string, string, string, string?]>([
    ['the boundary inside a line', part(FIELD, `q--b${PAY}`), `q--b${PAY}`],
    [
      'the boundary at the start of the value, which formidable keeps',
      part(FIELD, `--b${PAY}`),
      `--b${PAY}`,
    ],
    ['the boundary on a line before the value', part(FIELD, `--b\r\n${PAY}`), PAY],
    ['that line twice', part(FIELD, `--b\r\n--b\r\n-${PAY}`), `-${PAY}`],
    ['a value that looks like a file', part(FIELD, `--b${FIELD}; filename="q"\r\n\r\n${PAY}`), PAY],
    ['the end of the body inside a line', part(FIELD, `q--b--${PAY}`), `q--b--${PAY}`],
    ['a file name inside the name', part(inName, PAY), PAY],
    ['a file name in another header', part(otherHeader, PAY), PAY],
    ['a field to one parser, a file to another', part(twice, PAY), PAY],
    ['an empty file name', part(`${FIELD}; filename=""`, PAY), PAY],
    [
      'an escaped quote in the boundary',
      part(FIELD, PAY, 'b"c'),
      PAY,
      `${MULTI.slice(0, -1)}"b\\"c"`,
    ],
    ['a blank in the boundary', part(FIELD, PAY, ' b'), PAY, `${MULTI.slice(0, -1)}" b"`],
    ['two file names, the first one empty', part(`${FIELD}; filename=""; filename="q"`, PAY), PAY],
    [
      'two parameters with no `;` between them, to undici',
      part(`${FIELD}filename="${PAY}"`, 'v'),
      PAY,
    ],
    [
      'a blank after an encoded file name, to undici',
      part(`${FIELD}; filename*=UTF-8''${ESCAPED} z`, 'v'),
      PAY,
    ],
    [
      'a line that starts with a blank after a name, to undici',
      part(`${FIELD}; name=x'||1||'\r\n Z: w`, 'v'),
      "x'||1||'",
    ],
    [
      'a name with the delimiter in it, which busboy drops',
      part(`${FIELD.slice(0, -2)}x' OR\r\n--b 1=1 --"`, 'v'),
      PAY,
    ],
    [
      'a name cut in two, and a piece like the one between them at the end',
      `--b\r\n${FIELD.slice(0, -2)}x' OR\r\n--b 1=1 --\r\n--b"\r\n\r\nv\r\n--b--\r\n--b 1=1 --`,
      PAY,
    ],
    [
      'a file, something else and a field without blank lines, to busboy',
      `--b\r\n${FIELD}; filename="q"\r\n\r\n--b\r\n${FIELD}\r\n--b.\r\na\r\n--b\r\n${FIELD}\r\n\r\n--b\r\n${FIELD}; filename="q"; z=${PAY}\r\n--b--\r\n`,
      `${FIELD}; filename="q"; z=${PAY}`,
    ],
    ['a tab after a name, then a file name', part(`${FIELD}; name=y\tfilename="${PAY}"`, 'v'), PAY],
    [
      'a tab in an encoded file name',
      part(`${FIELD}; filename*=UTF-8''x%27\t||1||%27 z`, 'v'),
      "x'\t||1||'",
    ],
    [
      'a file name in the last head, without a blank line, to busboy',
      `${part(FIELD, 'v').slice(0, -7)}--b\r\n${FIELD}; filename="${PAY}"\r\n\r\n--b\r\n\r\n--b--\r\n`,
      PAY,
    ],
    [
      'a file after a part busboy skips, the value of a field before it',
      `--b\r\n${FIELD}\r\n\r\n--b\r\n--c\r\n${FIELD}\r\n\r\nv\r\n--b\r\n${FIELD}; filename="q"; z=${PAY}\r\n\r\nv\r\n--b--\r\n`,
      `${FIELD}; filename="q"; z=${PAY}\r\n\r\nv`,
    ],
    ['base64 with line breaks', part(encoded, folded), PAY],
    ['a delimiter that does not start a line', `z${part(FIELD, PAY)}`, PAY],
    [
      'a head without its blank line, to busboy the head of the next part',
      `--b\r\n${FIELD}\r\n${part(`${FIELD}; filename="q"`, PAY)}`,
      PAY,
    ],
    [
      'a header line that starts with a blank',
      part(`X: 1\r\n ${FIELD.replace(':', ' :')}; filename="${PAY}"`, 'x'),
      PAY,
    ],
    ['`filename*`', part(`${FIELD}; filename*=utf-8''..%2f..%2fetc`, 'x'), '../../etc'],
    ['folders before the file name', part(`${FIELD}; filename="a/${PAY}"`, 'x'), PAY],
  ])('%s', (_name, body, expected, type = MULTI) => {
    expect(texts(type, body)).toContain(expected);
  });

  it('reads a part in the charset it names, and names in latin1', () => {
    const typed = (charset: string) => `${FIELD}\r\nContent-Type: text/plain; charset=${charset}`;
    const wide = texts(MULTI, bytes(part(typed('utf-16le'), utf16(`\xe9${PAY}`))));
    expect(wide).toContain(`\xe9${PAY}`);
    expect(texts(MULTI, bytes(part(typed('latin1'), `\xe9${PAY}`)))).toContain(`\xe9${PAY}`);
    const named = part(`${FIELD}; filename="\xc3\xa9${PAY}"`, 'x');
    expect(texts(MULTI, bytes(named))).toEqual(
      expect.arrayContaining([`\xe9${PAY}`, `\xc3\xa9${PAY}`]),
    );
  });

  it('reads a body handed over as text', () => {
    const headers = { 'content-type': MULTI };
    const body = part(`${FIELD}; filename=""`, `\xe9\u20ac${PAY}`);
    const { values } = normalizeRequest({ method: 'POST', url: '/', headers, body });
    expect(values.map(({ value }) => value)).toContain(`\xe9\u20ac${PAY}`);
  });

  it('still takes only the name of a file', () => {
    const found = texts(MULTI, part(`${FIELD}; filename="a.txt"`, PAY));
    expect(found).toContain('a.txt');
    expect(found).not.toContain(PAY);
  });
});

describe('forms and targets', () => {
  const sent = encodeURIComponent(PAY);

  it('reads the query Fastify reads after `#` and `;`', () => {
    for (const url of [`/s#id=${sent}`, `/s;id=${sent}`]) expect(texts('', '', url)).toContain(PAY);
    expect(texts('', '', `/s?id=1#${sent}`)).toContain(`1#${PAY}`);
    const { path, rawQuery } = normalizeRequest({ method: 'GET', url: '/s?a=1#b?c' });
    expect([path, rawQuery]).toEqual(['/s', 'a=1']);
  });

  it('ends a name at `]=`, as qs does', () => {
    expect(texts(FORM, `f[a=b]=${sent}`)).toContain(PAY);
  });

  it('takes the names in brackets one by one, and a broken name as it was sent', () => {
    for (const body of [`sort[${sent}]=asc`, `a[b][${sent}][]=1`])
      expect(texts(FORM, body)).toContain(PAY);
    expect(texts(FORM, `x'%ff=1`)).toContain("x'%ff");
    expect(texts(FORM, `a%5B%ff'%5D=1`)).toContain("%ff'");
    expect(texts(FORM, `a=%5D%ff'`)).toContain("]%ff'");
    expect(texts('', '', `/?a=\xe9%ff'`)).toContain("\ufffd\ufffd'");
  });

  it('reads escapes in the charset of the form', () => {
    expect(texts(`${FORM}; charset=iso-8859-1`, `a=%c3%a9${sent}`)).toContain(`\xc3\xa9${PAY}`);
    const wide = [...bytes(utf16(PAY))].map((b) => `%${b.toString(16).padStart(2, '0')}`).join('');
    expect(texts(`${FORM}; charset=utf-16le`, `a=${wide}`)).toContain(PAY);
  });

  it('keeps the last value however many every source has', () => {
    const fill = (name: string, glue: string) =>
      Array.from({ length: 999 }, (_, i) => `${name}${i}=${name}v${i}`).join(glue);
    const body = `${fill('b', '&')}&id=${sent}`;
    expect(texts(FORM, body, `/?${fill('q', '&')}`, fill('c', ';'))).toContain(PAY);
  });

  it('reads a JSON cookie of cookie-parser', () => {
    const cookie = `id=j:${encodeURIComponent(JSON.stringify([PAY]))}`;
    expect(texts('', '', '/', cookie)).toContain(PAY);
  });
});

describe('bodies read by hand', () => {
  const long = JSON.stringify([PAY, 'p'.repeat(9_000)]);
  const document = `{ user(name: "${PAY}") { id } }`;
  const operations = part(
    FIELD.replace('"a"', '"operations"'),
    JSON.stringify({ query: document }),
  );
  const GRAPHQL = 'application/graphql';
  it.each<[string, string, string, string?]>([
    ['a form with blanks in it', 'text/plain', `a=1&id=${PAY}`],
    ['a form that starts like XML', 'text/plain', `<=1&id=${PAY}`],
    ['a form with a zero byte', 'image/png', `id=${PAY}&z=\0`],
    ['XML under a form type', FORM, `<a>${PAY}</a>`],
    ['one JSON document a line', 'application/x-ndjson', `{"a":1}\n{"a":"${PAY}"}`],
    ['long JSON in a field', MULTI, part(FIELD, long)],
    ['an argument of a server action', 'text/plain', JSON.stringify([`$$${PAY}`]), `$${PAY}`],
    ['a GraphQL document alone', GRAPHQL, document],
    ['a GraphQL document in a form', FORM, `query=${encodeURIComponent(document)}`],
    ['the `operations` of a GraphQL upload', MULTI, operations],
    ['a GraphQL comment with quotes', GRAPHQL, `# """\n${document}`],
    ['a GraphQL escape in braces', GRAPHQL, document.replace("'", '\\u{27}')],
    [
      'a GraphQL text with a tab',
      GRAPHQL,
      document.replace("x'", '\t\\u0027'),
      `\t${PAY.slice(1)}`,
    ],
    ['a GraphQL block', GRAPHQL, `{ a(b: """\n    q \\"""\n    ${PAY}\n  """) }`, `q """\n${PAY}`],
  ])('%s', (_name, type, body, expected = PAY) => {
    expect(texts(type, body)).toContain(expected);
  });

  it.each<[string, string]>([
    ['character data', "<a>x' OR <![CDATA[1=1 --]]></a>"],
    ['a comment', "<a>x' OR <!-- > ' -->1=1 --</a>"],
    ['a `>` before it in the tag', `<a t=">" b="${PAY}"/>`],
    ['a name in another script', `<\xe9 \xe9="${PAY}"/>`],
    ['an entity of the document', `<!DOCTYPE a [<!ENTITY q "'">]><a>x&q; OR 1=1 --</a>`],
  ])('XML text split or hidden by %s', (_name, body) => {
    expect(texts('application/xml', body)).toContain(PAY);
  });
});

describe('a content type with more in it than one type', () => {
  const LIST = [
    `text/plain, ${MULTI}`,
    `application/json, ${MULTI}`,
    `image/png, ${MULTI}`,
    `${FORM}, ${MULTI}`,
    `${MULTI}, x`,
  ];
  // A line before the disposition, so that the boundary is not found by the line after it.
  const file = `--b\r\n${FIELD.replace('"a"', '"f"')}; filename="q"\r\n\r\n\xff\0\r\n`;
  const body = bytes(file + part(`X-A: 1\r\n${FIELD}`, PAY));
  it.each(LIST)('%s: `formData()` goes by the last one', (type) => {
    expect(texts(type, body)).toContain(PAY);
  });

  it('takes the word for multipart where formidable does', () => {
    expect(texts('application/x-multipart; boundary=b', body)).toContain(PAY);
  });
});

describe('UTF-16 and UTF-32 without a byte order', () => {
  const units = (size: number, order: 'be' | 'le', mark = '') =>
    bytes(
      [...`${mark}${PAY}`]
        .map((c) => {
          const code = c.charCodeAt(0);
          const pair = [String.fromCharCode(code & 255), String.fromCharCode(code >> 8)];
          const unit = [...pair, ...'\0'.repeat(size - 2)];
          return (order === 'le' ? unit : unit.reverse()).join('');
        })
        .join(''),
    );
  it.each<[string, number]>([
    ['utf-16', 2],
    ['utf-32', 4],
    ['ucs2', 2],
  ])('%s is read in both', (charset, size) => {
    for (const type of ['text/plain', 'application/octet-stream'])
      for (const mark of ['', '\ufeff'])
        for (const order of ['be', 'le'] as const)
          expect(texts(`${type}; charset=${charset}`, units(size, order, mark))).toContain(PAY);
  });
});

it('keeps the operator at the end of a path that is too long to keep whole', () => {
  const { values } = normalizeRequest({
    method: 'POST',
    url: '/',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ['k'.repeat(300)]: { password: { $ne: 'x' } } }),
  });
  expect(values.find(({ value }) => value === 'x')?.key).toMatch(/\.\$ne$/);
});

it('gives the parts of a dotted name, which `parseBody({ dot: true })` of Hono nests', () => {
  for (const name of [`sort.${PAY}`, `.${PAY}[]`])
    expect(texts(FORM, `${encodeURIComponent(name)}=asc`)).toContain(PAY);
  expect(texts(FORM, `a[b][${encodeURIComponent(PAY)}=asc`)).toContain(`[${PAY}`);
});

it('leaves out the parts of a forwarded header that are plain addresses', () => {
  const headers = { host: 'localhost:3000', 'x-forwarded-for': '10.0.0.1, ::1' };
  const { values } = normalizeRequest({ method: 'GET', url: '/', headers });
  expect(values.filter(({ source }) => source === 'header')).toHaveLength(2);
});

describe('an upload that names a charset', () => {
  const upload = (type: string, body: Uint8Array) =>
    normalizeRequest({ method: 'PUT', url: '/', headers: { 'content-type': type }, body });
  // The start of a PNG, then what a compressed picture holds by chance.
  const picture = bytes(`\x89PNG\r\n\x1a\n\0\0${'<a b=c&d="\xff\0">'.repeat(500)}`);

  it('is not read as text when it is a picture', () => {
    for (const type of ['image/png; charset=binary', 'application/octet-stream; charset=latin1'])
      expect(upload(type, picture).values.filter(({ source }) => source === 'body')).toEqual([]);
  });

  it('is read in that charset when it is text', () => {
    const { values } = upload('image/png; charset=latin1', bytes('{"a":"x\xe9\' OR 1"}'));
    expect(values.map(({ value }) => value)).toContain("x\xe9' OR 1");
  });
});
