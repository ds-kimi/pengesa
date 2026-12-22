import assert from 'node:assert/strict';
import { test } from 'node:test';
import { examples } from '../../lib/check/examples.ts';
import { fromHash, toHash } from '../../lib/check/share.ts';

test('a shared address gives back the same value', () => {
  for (const { value, way, dialect } of examples) {
    assert.deepEqual(fromHash(toHash({ value, way, dialect })), { value, way, dialect });
  }
});

test('an address that somebody changed is refused, or cut to what the field takes', () => {
  assert.equal(fromHash(''), undefined);
  assert.equal(fromHash('#value=a&app=eval&db=postgres'), undefined);
  assert.equal(fromHash('#value=a&app=pasted&db=oracle'), undefined);
  assert.equal(fromHash('#app=pasted&db=mysql'), undefined);
  const long = fromHash(`#value=${'a%0A'.repeat(200)}&app=pasted&db=mysql`);
  assert.equal(long?.value.length, 120);
  assert.doesNotMatch(long?.value ?? '', /\n/);
});
