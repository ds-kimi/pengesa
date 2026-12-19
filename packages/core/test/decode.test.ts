import { describe, expect, it } from 'vitest';
import {
  htmlEntityDecode,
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
