import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Part } from '../../components/ui/query/parts.ts';
import { answer } from '../../lib/check/answer.ts';
import { examples } from '../../lib/check/examples.ts';
import type { Answer, Dialect, Setting, Way } from '../../lib/check/types.ts';

const pasted: Setting = { way: 'pasted', dialect: 'postgres' };
const parts = ({ lines }: Answer): Part[] => lines.flat();
const only = (result: Answer, as: Part['as']) => parts(result).filter((part) => part.as === as);

for (const example of examples) {
  test(`example: ${example.name}`, () => {
    const result = answer(example.value, example);
    assert.equal(result.reported, example.attack);
    assert.equal(only(result, 'breach').length > 0, example.attack);
  });
}

test('an ordinary value is one piece, however long', () => {
  const value = 'a long sentence; '.repeat(7);
  assert.deepEqual(
    only(answer(value, pasted), 'value').map((part) => part.text),
    [value],
  );
});

test('the piece that stops being a value is the quote, not what is before it', () => {
  const result = answer("socks' OR 1=1 --", pasted);
  assert.equal(only(result, 'value')[0]?.text, 'socks');
  assert.equal(only(result, 'breach')[0]?.text, "'");
  assert.equal(only(result, 'breach')[0]?.label, 'closes the string');
});

test('the same value passes on one database and not on another', () => {
  const value = "\\' OR 1=1 --";
  assert.equal(answer(value, { way: 'doubled', dialect: 'postgres' }).reported, false);
  assert.equal(answer(value, { way: 'doubled', dialect: 'mysql' }).reported, true);
});

test('says what it does not check, and when it is wrong', () => {
  assert.match(answer("'", pasted).headline, /too short/);
  assert.match(answer('name =', pasted).headline, /by mistake/);
  assert.match(answer('', pasted).headline, /Nothing/);
});

test('the drawing holds the whole query, and pieces exactly when the value broke out', () => {
  const alphabet = [
    "'",
    '"',
    '\\',
    ' ',
    'OR',
    '1',
    '=',
    '--',
    '#',
    '/*',
    '*/',
    ';',
    'a',
    '$$',
    '`',
  ];
  const settings = (['pasted', 'doubled', 'number'] as Way[]).flatMap((way) =>
    (['postgres', 'mysql', 'sqlite'] as Dialect[]).map((dialect) => ({ way, dialect })),
  );
  let seed = 7;
  const next = () => {
    seed = (seed * 48271) % 2147483647;
    return seed;
  };
  for (let i = 0; i < 20_000; i++) {
    const value = Array.from({ length: 1 + (next() % 6) }, () => alphabet[next() % 15]).join('');
    const setting = settings[i % 9] as Setting;
    const result = answer(value, setting);
    const written = setting.way === 'doubled' ? value.replaceAll("'", "''") : value;
    const text = parts(result)
      .map((part) => part.text)
      .join('');
    const where = `${JSON.stringify(value)} ${setting.way} ${setting.dialect}`;
    assert.ok(text.startsWith('SELECT name, price') && text.includes(written), where);
    assert.ok(text.endsWith(' AND public = true'), where);
    if (!result.headline.includes('mistake')) {
      assert.equal(only(result, 'breach').length > 0, result.reported, where);
    }
  }
});
