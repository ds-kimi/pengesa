import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layLines } from '../../lib/check/pieces/lines.ts';

test('a part that does not fit starts the next line, and is not cut', () => {
  const long = 'x'.repeat(50);
  assert.deepEqual(layLines([{ text: 'WHERE a = ' }, { text: long }, { text: ' AND b' }]), [
    [{ text: 'WHERE a = ' }],
    [{ text: long }],
    [{ text: ' AND b' }],
  ]);
});

test('a label needs room too, or it leaves a phone screen', () => {
  const last = { text: '--', as: 'breach', label: 'hides the rest' } as const;
  assert.equal(layLines([{ text: 'y'.repeat(28) }, last]).length, 2);
  assert.equal(layLines([{ text: 'y'.repeat(20) }, last]).length, 1);
});
