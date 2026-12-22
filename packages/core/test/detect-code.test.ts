import { describe, expect, it } from 'vitest';
import {
  buildCandidates,
  detectCodeInjection,
  looksLikeCodeInjection,
  tokenizeJs,
} from '../src/index.ts';

const read = (code: string) =>
  tokenizeJs(code)
    .filter((t) => t.kind !== 'space')
    .map((t) => `${t.kind}:${code.slice(t.start, t.end)}`);

const check = (code: string, value: string) =>
  detectCodeInjection(code, buildCandidates([{ source: 'query', key: 'q', value }]));

describe('JavaScript tokenizer', () => {
  it('covers the code end to end', () => {
    const code = 'a = "b\\"c" + `d ${ {e: 1}.e } f` / 2 /* g */ // h\n/i[/]/g.test(x)';
    const tokens = tokenizeJs(code);
    expect(tokens[0]?.start).toBe(0);
    expect(tokens.at(-1)?.end).toBe(code.length);
    tokens.forEach((token, i) => {
      if (i > 0) expect(token.start).toBe(tokens[i - 1]?.end);
    });
  });

  it('reads strings, comments and template text as text', () => {
    expect(read('f("a;b", \'c\') // d')).toEqual([
      'word:f',
      'syntax:(',
      'syntax:"',
      'text:a;b',
      'syntax:"',
      'syntax:,',
      "syntax:'",
      'text:c',
      "syntax:'",
      'syntax:)',
      'syntax://',
      'text: d',
    ]);
  });

  it('follows code inside a template substitution, braces included', () => {
    expect(read('`a${ {b: 1}.b }c`')).toEqual([
      'syntax:`',
      'text:a',
      'syntax:${',
      'syntax:{',
      'word:b',
      'syntax::',
      'number:1',
      'syntax:}',
      'syntax:.',
      'word:b',
      'syntax:}',
      'text:c',
      'syntax:`',
    ]);
  });

  it('tells a regular expression from a division by the token before', () => {
    expect(read('a / b / c')).not.toContain('text: b ');
    expect(read('return /a b/g')).toContain('text:a b');
    expect(read('(x) / 2 / y')).not.toContain('text: 2 ');
  });

  it('never throws on code that does not parse', () => {
    for (const code of ['"open', '`open ${', '/* open', '/open', '}}}', '\\u0061']) {
      expect(() => tokenizeJs(code)).not.toThrow();
    }
  });
});

describe('code injection at a sink', () => {
  it('finds a value that leaves its string', () => {
    const value = '"; process.exit(1); "';
    expect(check(`return "${value}"`, value)?.reason).toBe(
      'value spans more than one JavaScript token',
    );
  });

  it('finds a value appended as code', () => {
    const value = '1; require("child_process")';
    expect(check(`return ${value}`, value)).toBeDefined();
  });

  it('finds a template substitution smuggled into template text', () => {
    const value = '${process.exit()}';
    expect(check(`return \`hello ${value}\``, value)).toBeDefined();
  });

  it('finds a value that ends a comment', () => {
    const value = 'note */ evil() /*';
    expect(check(`/* ${value} */ return 1`, value)).toBeDefined();
  });

  it('allows a value kept inside a string, escaped quotes included', () => {
    expect(check('x = "hello world"', 'hello world')).toBeUndefined();
    expect(check('x = "say \\"hi\\" now"', 'say \\"hi\\" now')).toBeUndefined();
    expect(check('x = `a b ${y}`', 'a b ')).toBeUndefined();
  });

  it('allows a number, signed or not', () => {
    expect(check('return x * -2.5', '-2.5')).toBeUndefined();
    expect(check('return 1.5', '1.5')).toBeUndefined();
  });
});

describe('code injection at the request layer', () => {
  it('flags the usual shapes', () => {
    expect(looksLikeCodeInjection('require("child_process").exec("id")')).toBeDefined();
    expect(looksLikeCodeInjection("'); process.exit(); ('")).toBeDefined();
    expect(
      looksLikeCodeInjection('this.constructor.constructor("return process")()'),
    ).toBeDefined();
    expect(looksLikeCodeInjection('${process.env.SECRET}')).toBeDefined();
  });

  it('leaves prose alone', () => {
    expect(looksLikeCodeInjection('I need to evaluate the process')).toBeUndefined();
    expect(looksLikeCodeInjection('import the CSV file, then export')).toBeUndefined();
  });
});

describe('places where a value was read as part of something else', () => {
  const found = (code: string, value: string) =>
    detectCodeInjection(code, buildCandidates([{ source: 'query', key: 'q', value }]));

  it('reads the "/" after "a++" and after a property as a division', () => {
    const value = '";process.exit();"';
    expect(found(`x = a++ / 2 + "${value}" / 3`, value)).toBeDefined();
    expect(found(`x = o.return / 2 + "${value}" / 3`, value)).toBeDefined();
    expect(found('x = a++ / 2 + "a//b" / 3', 'a//b')).toBeUndefined();
  });

  it('takes no Unicode space for a letter', () => {
    expect(found('return a\u00a0in\u00a0process', 'a\u00a0in\u00a0process')).toBeDefined();
  });

  it('looks past any number of harmless places', () => {
    expect(found(`${'"a;b" '.repeat(40)}a;b`, 'a;b')).toBeDefined();
  });
});
