import { describe, expect, it } from 'vitest';
import {
  base64Texts,
  htmlEntityDecode,
  lenientForms,
  percentDecode,
  percentDecodeDeep,
  stripNul,
  unicodeDecode,
  variants,
} from '../src/index.ts';

describe('percentDecode', () => {
  it('decodes UTF-8 sequences and keeps malformed escapes', () => {
    expect(percentDecode('%C3%A9t%C3%A9')).toBe('été');
    expect(percentDecode('100%')).toBe('100%');
    expect(percentDecode('%zz%4')).toBe('%zz%4');
    expect(percentDecode('%E0%A4%A')).toBe('\ufffd%A');
  });

  // A long text goes to the platform, a short one is read escape by escape.
  it.each(['%C3%A9', '%EF%BB%BFx', '+%2B+', '\ud800%41', '%ff', '%C3', '%ED%A0%80', '%', '%zz'])(
    'reads %j in a long text as in a short one',
    (piece) => {
      const filler = 'a'.repeat(300);
      for (const plus of [false, true]) {
        expect(percentDecode(filler + piece, plus)).toBe(filler + percentDecode(piece, plus));
        const forms = lenientForms(piece, plus).map((form) => filler + form);
        expect(lenientForms(filler + piece, plus)).toEqual(forms);
      }
    },
  );

  it('turns + into a space only when asked', () => {
    expect(percentDecode('a+b')).toBe('a+b');
    expect(percentDecode('a+b%2B', true)).toBe('a b+');
  });

  it('decodes nested encodings until stable', () => {
    expect(percentDecodeDeep('%252e%252e%252f')).toBe('../');
    expect(percentDecodeDeep('%25252e', 1)).toBe('%252e');
  });
});

describe('other passes', () => {
  it('decodes unicode escapes and folds compatibility forms', () => {
    expect(unicodeDecode('%u003cscript%u003e')).toBe('<script>');
    expect(unicodeDecode('\\x3c\\u0073\\u{63}')).toBe('<sc');
    expect(unicodeDecode('ＳＥＬＥＣＴ')).toBe('SELECT');
    expect(unicodeDecode('\\u{110000}')).toBe('\\u{110000}');
  });

  it('decodes HTML references, with and without semicolons', () => {
    expect(htmlEntityDecode('&lt;a&gt;&#60;&#x3C;&#x3c')).toBe('<a><<<');
    expect(htmlEntityDecode('java&Tab;script&colon;')).toBe('java\tscript:');
    expect(htmlEntityDecode('&#0;&#xD800;&unknown;')).toBe('&#0;&#xD800;&unknown;');
  });

  it('strips NUL bytes', () => {
    expect(stripNul('se\0lect')).toBe('select');
  });
});

describe('variants', () => {
  it('lists raw first and the fully decoded form', () => {
    const v = variants('%26lt%3Bscript%26gt%3B');
    expect(v[0]).toBe('%26lt%3Bscript%26gt%3B');
    expect(v).toContain('&lt;script&gt;');
    expect(v).toContain('<script>');
  });

  it('returns one value for plain input', () => {
    expect(variants('hello')).toEqual(['hello']);
  });

  it('does only one cheap pass on huge values', () => {
    const huge = `${'a'.repeat(20_000)}%3C`;
    expect(variants(huge)).toEqual([huge, `${'a'.repeat(20_000)}<`]);
  });
});

describe('readings that take a short way', () => {
  it('reads base64 as leniently as Buffer.from', () => {
    // The texts as they read, then the bytes 27 ff 27 41 42 43 and ef bf bd ff 27 41.
    const all = (value: string) => Object.values(base64Texts(value)).flat();
    expect(all('JyBPUiAxPTEg77+9IC0t')).toContain("' OR 1=1 \ufffd --");
    expect(all('JyBPUiAnw6knPSfDqQ==')).toContain("' OR 'é'='é");
    expect(all('J/8nQUJD')).toContain("'\ufffd'ABC");
    // The payload with 01 after it, then with what Node skips or drops.
    for (const value of ['JyBPUiAxPTEgLS0B', 'JyBPU!iAxPTEgLS0B', 'JyBPUiAxPTEgLS0BA'])
      expect(all(value)).toContain("' OR 1=1 --\x01");
    expect(all('JyBPUiAxPTEgLS0=JyBP')).toContain("' OR 1=1 --");
  });

  it('keeps nothing of a word or of prose, which decode to noise', () => {
    for (const value of ['name', 'password', 'administrator', 'The quick brown fox, again.'])
      expect(base64Texts(value)).toEqual({ texts: [], asIs: [] });
  });

  it('gives no second form for escapes every decoder reads alike', () => {
    expect(lenientForms('%27%20or+%5b1%5D', true)).toEqual([]);
    expect(lenientForms('%c3%a9')).toEqual([]);
    expect(lenientForms('%27a%ff')).toEqual(['%27a%ff', "'a%ff"]);
    expect(lenientForms('%27%')).toEqual(['%27%', "'%"]);
  });
});
