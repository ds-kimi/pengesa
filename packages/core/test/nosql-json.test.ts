import { describe, expect, it } from 'vitest';
import { detectNoSqlInjection, type UserValue } from '../src/index.ts';

const TEXT = '{"role":{"$ne":"x"}}';

const find = (filter: unknown, value: string) => {
  const sent: UserValue[] = [{ source: 'query', key: 'filter', value }];
  return detectNoSqlInjection(filter, sent);
};

// `find(JSON.parse(...))` of a parameter, in the ways that give the same filter.
describe('a filter in the text of a parameter', () => {
  it.each([
    ['as it is', TEXT],
    ['after a blank', ` ${TEXT}`],
    ['after a line break', `\r\n\t${TEXT}`],
    ['after a blank in a JSON cookie', `j: ${TEXT}`],
    ['percent-encoded once more', encodeURIComponent(TEXT)],
    ['with only its quotes percent-encoded', TEXT.replaceAll('"', '%22')],
    ['with only its `$` percent-encoded', TEXT.replace('$', '%24')],
    ['with that in base64', btoa(TEXT.replace('$', '%24'))],
    ['in base64', btoa(TEXT)],
    ['in base64, after a blank', btoa(` ${TEXT}`)],
    ['in base64 of percent escapes', btoa(encodeURIComponent(TEXT))],
  ])('is found %s', (_name, value) => {
    expect(find({ role: { $ne: 'x' } }, value)).toBeDefined();
  });

  it('is found in base64 with a byte that is not UTF-8 in one of its texts', () => {
    const value = btoa('{"role":{"$ne":"\xff"}}');
    expect(find({ role: { $ne: '\ufffd' } }, value)).toBeDefined();
  });

  it('is found with a quote in the operand, encoded once more than the rest', () => {
    const value = encodeURIComponent('{"role":{"$ne":"a%22b"}}');
    expect(find({ role: { $ne: 'a%22b' } }, value)).toBeDefined();
  });

  it('is found after a value that is JSON in every round of decoding', () => {
    const sent: UserValue[] = [
      { source: 'query', key: 'a', value: JSON.stringify(Array(2_500).fill('%252541')) },
      { source: 'query', key: 'filter', value: TEXT },
    ];
    expect(detectNoSqlInjection({ role: { $ne: 'x' } }, sent)).toBeDefined();
  });

  it('leaves an operator of the application next to a filter without it', () => {
    const filter = { role: { $ne: 'admin' }, name: 'Ann' };
    expect(find(filter, ' {"name":"Ann"}')).toBeUndefined();
    expect(find(filter, '100% {"name":"Ann"}')).toBeUndefined();
  });
});

describe('a list of values looked at again', () => {
  it('gives the same answer for the same call, and another for another', () => {
    const sent: UserValue[] = [
      { source: 'query', key: 'filter', value: TEXT },
      { source: 'body', key: 'name[$gt]', value: '' },
      { source: 'body', key: 'field', value: '$comment' },
    ];
    const reasons = [{ role: { $ne: 'x' } }, { role: { $ne: 'y' } }, { name: { $gt: '' } }].concat({
      $comment: '$comment',
    } as never);
    const ask = () => reasons.map((filter) => detectNoSqlInjection(filter, sent)?.value.key);
    expect(ask()).toEqual(['filter.role.$ne', undefined, 'name[$gt]', 'field']);
    expect(ask()).toEqual(['filter.role.$ne', undefined, 'name[$gt]', 'field']);
    expect(detectNoSqlInjection({ role: { $ne: 'x' } }, sent.slice(1))).toBeUndefined();
  });
});
