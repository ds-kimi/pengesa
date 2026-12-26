import { describe, expect, it } from 'vitest';
import { bodyValues, normalizeRequest } from '../src/index.ts';

// A client writes how a body is to be read, and can ask for it to be read a
// thousand times. The times are far above what is needed, for a busy machine,
// and far below what each took before: ten seconds to minutes.

const bytes = (text: string) => new TextEncoder().encode(text);

/** `count` spellings of one charset, all of which a decoder takes for UTF-32. */
function spellings(count: number): string {
  const dashed = (n: number) =>
    [...'utf32'.padEnd(12, '-')].map((c, bit) => ((n >> bit) & 1 ? `${c}-` : c)).join('');
  return Array.from({ length: count }, (_, n) => `;charset=${dashed(n)}`).join('');
}

function took(contentType: string, body: string): { ms: number; values: readonly string[] } {
  const start = performance.now();
  const headers = { 'content-type': contentType };
  const request = normalizeRequest({ method: 'POST', url: '/', headers, body: bytes(body) });
  const values = request.values.map(({ value }) => value);
  return { ms: performance.now() - start, values };
}

describe('the work a body asks for', () => {
  it('does not grow with the charsets a part names', () => {
    const type = `Content-Type: text/plain${spellings(2_000)}`;
    const head = `--b\r\nContent-Disposition: form-data; name=a\r\n${type}`;
    const body = `${head}\r\n\r\n${'a'.repeat(300_000)}\r\n--b--`;
    expect(took('multipart/form-data; boundary=b', body).ms).toBeLessThan(2_000);
  });

  it.each([
    ['quotes', '"'],
    ['blanks', ' '],
    ['parameters', ' a="'],
    ['delimiters', '\r\n--b\r\n'],
  ])('does not grow faster than the head of a part: %s', (_, unit) => {
    const line = unit.repeat(900_000 / unit.length);
    const body = `--b\r\nContent-Disposition: form-data; name=a b${line}\r\n\r\nv\r\n--b--`;
    expect(took('multipart/form-data; boundary=b', body).ms).toBeLessThan(3_000);
  });

  it.each([
    ['parameters', `filename="q"${'; a=b'.repeat(90_000)}`],
    ['no name', `filename*=${'; a=b'.repeat(90_000)}`],
    ['two kilobytes', `filename*=${'; a=b'.repeat(400)}`],
    ['a long charset', `name=q\r\nContent-Type: a; charset=${'-'.repeat(400_000)}`],
    ['a long name', `name="${'a[.'.repeat(120_000)}"`],
  ])('does not grow with a head that is that of every part: %s', (_, head) => {
    const parts = '--b\r\n\r\n\r\nv\r\n'.repeat(40_000);
    const body = `--b\r\nContent-Disposition: form-data; ${head}\r\n${parts}--b--`;
    const { ms, values } = took('multipart/form-data; boundary=b', body);
    expect(ms).toBeLessThan(3_000);
    expect(values.reduce((sum, value) => sum + value.length, 0)).toBeLessThan(10_000_000);
  });

  it('does not grow with the charsets of the content type', () => {
    const { ms } = took(`text/plain${spellings(400)}`, 'a'.repeat(900_000));
    expect(ms).toBeLessThan(3_000);
  });

  it('reads the first and the last charset of many, which are those a parser takes', () => {
    const wide = [..."x' OR 1=1 --"].map((c) => `${c}\0`).join('');
    const others = Array.from({ length: 40 }, (_, n) => `;charset=none${n}`).join('');
    const last = `${others};charset=utf-16le`;
    for (const type of [`;charset=utf-16le${others}`, last, others.slice(0, 80) + last + last])
      expect(took(`text/plain${type}`, wide).values).toContain("x' OR 1=1 --");
  });
});

describe('a parameter between others in the quotes of a header', () => {
  const quoted = (name: string) =>
    `; x="${Array.from({ length: 9 }, (_, n) => `; ${name}=no${n}`).join('')}"`;
  it('is read: the charset', () => {
    const wide = [..."x' OR 1=1 --"].map((c) => `${c}\0`).join('');
    const type = `text/plain${quoted('charset')}; charset=utf-16le${quoted('charset')}`;
    expect(took(type, wide).values).toContain("x' OR 1=1 --");
  });

  it('is read: the boundary', () => {
    const body = `--b\r\nContent-Disposition: form-data; name="a"\r\n\r\nx' OR 1=1 --\r\n--b--`;
    const type = `multipart/form-data${quoted('boundary')}; boundary=b${quoted('boundary')}`;
    expect(took(type, body).values).toContain("x' OR 1=1 --");
  });

  it('makes the body one that was not read whole, when there are many', () => {
    const cut = (type: string) =>
      normalizeRequest({ method: 'POST', url: '/', headers: { 'content-type': type }, body: 'a' })
        .bodyTruncated;
    expect(cut(`text/plain${quoted('charset')}`)).toBe(true);
    expect(cut('multipart/form-data; boundary=b; charset=utf-8')).toBe(false);
    // iconv skips the dashes and knows the charset; nothing here does.
    const bytesOf = { method: 'POST', url: '/', body: bytes('a') };
    const headers = { 'content-type': `text/plain; charset=cp037${'-'.repeat(80)}` };
    expect(normalizeRequest({ ...bytesOf, headers }).bodyTruncated).toBe(true);
  });

  it('takes no longer for a long name', () => {
    expect(took(`text/plain;${'a'.repeat(60_000)}`, 'a').ms).toBeLessThan(1_000);
  });
});

describe('a field cut at one of many boundaries', () => {
  const others = Array.from({ length: 60 }, (_, n) => `; boundary=no${n}`).join('');
  const body = `--b
Content-Disposition: form-data; name="a"

x' OR 1=1 --
--b--`;
  const last = `${others}; boundary=b`;
  const none = '; boundary='.repeat(9);
  const lists = [`; boundary=b${others}`, last, `${others.slice(0, 65)}${last}${last}`];
  it.each([...lists, `${none}; boundary=b${none}`])('is read: %s', (listed) => {
    expect(took(`multipart/form-data${listed}`, body).values).toContain("x' OR 1=1 --");
  });
});

describe('entities of an XML body', () => {
  const document = (entities: string, content: string) =>
    `<!DOCTYPE a [${entities}]><a>${content}</a>`;

  it('do not make more text than a body may hold', () => {
    const big = `<!ENTITY x "${'y'.repeat(60_000)}">`;
    const values = bodyValues(document(big, '<b>&x;</b>'.repeat(900)), 'application/xml');
    expect(values.reduce((sum, { value }) => sum + value.length, 0)).toBeLessThan(1_000_000);
  });

  it('are resolved behind a long text, or behind many short ones', () => {
    const payload = `<!ENTITY p "x&#39; OR 1=1 --"><!ENTITY s "s">`;
    for (const front of ['y'.repeat(70_000), '&s;'.repeat(70_000)]) {
      const [text] = bodyValues(document(payload, `${front}&p;`), 'text/xml').filter(
        ({ key }) => key === 'a',
      );
      expect(text?.value.endsWith("x' OR 1=1 --")).toBe(true);
    }
  });

  it('are values of their own once no more is written out', () => {
    const big = `<!ENTITY x "${'y'.repeat(60_000)}"><!ENTITY p "x&#39; OR 1=1 --">`;
    const body = document(big, `${'<b>&x;</b>'.repeat(50)}<b>&p;</b>`);
    const values = bodyValues(body, 'application/xml').map(({ value }) => value);
    expect(values).toContain("x' OR 1=1 --");
  });

  it('stay few in a text cut into many pieces', () => {
    const big = `<!ENTITY x "${'y'.repeat(1_000)}">`;
    const values = bodyValues(document(big, '&x;<!---->'.repeat(50_000)), 'application/xml');
    const [text] = values.filter(({ key }) => key === 'a');
    expect(text?.value.length).toBeLessThan(2_000_000);
  });

  it('are still put together in a short text behind that', () => {
    const big = `<!ENTITY x "${'y'.repeat(60_000)}"><!ENTITY p "x&#39; OR"><!ENTITY q " 1=1 --">`;
    const values = bodyValues(document(big, `${'<b>&x;</b>'.repeat(50)}<b>&p;&q;</b>`), 'text/xml');
    expect(values.map(({ value }) => value)).toContain("x' OR 1=1 --");
  });
});
