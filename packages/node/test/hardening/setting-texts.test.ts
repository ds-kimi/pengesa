import { readSetting, type SettingRead } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { readText } from '../../src/tenant/setting/texts.ts';

const read = (sql: string, over: Partial<SettingRead> = {}): SettingRead => ({
  ...{ sql, values: [], setting: 'app.tenant_id', initial: null, backslashEscapes: undefined },
  ...over,
});

/** Read once, then again as `over` says: the second answer has to be its own. */
function again(sql: string, first: Partial<SettingRead>, over: Partial<SettingRead>): void {
  readText(read(sql, first));
  expect(readText(read(sql, over))).toEqual(readSetting(read(sql, over)));
}

describe('a text kept once it was read', () => {
  it('is read again for another value given to set_config', () => {
    const sql = "SELECT set_config('app.tenant_id', $1, true)";
    again(sql, { values: ['t1'] }, { values: ['t2'] });
    again(`WITH a AS (${sql}) SELECT * FROM invoices`, { values: ['t1'] }, { values: ['t2'] });
    again('SELECT "set_config"($1, $2, false)', {}, { values: ['app.tenant_id', 't2'] });
  });

  it('is read again for another setting, start or backslash', () => {
    again("SET app.tenant_id = 't1'", { setting: 'app.org_id' }, {});
    again('RESET app.tenant_id', { initial: undefined }, {});
    again("SELECT * FROM a WHERE b = ''' OR c = ''", { backslashEscapes: false }, {});
  });

  it('is the same object for the same text, until many others came', () => {
    const sql = 'SELECT * FROM invoices WHERE id = $1';
    const first = readText(read(sql, { values: [1] }));
    expect(readText(read(sql, { values: [2] }))).toBe(first);
    for (let i = 0; i < 1_000; i++) readText(read(`SELECT ${i}`));
    expect(readText(read(sql))).not.toBe(first);
    const long = `SELECT * FROM a WHERE b = '${'x'.repeat(5_000)}'`;
    expect(readText(read(long))).not.toBe(readText(read(long)));
  });
});
