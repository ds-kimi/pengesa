import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeParts } from '../components/ui/query/parts.ts';

test('two pieces with the same text have different places', () => {
  const [line] = placeParts([[{ text: '1', as: 'breach' }, { text: '=' }, { text: '1' }]]);
  assert.deepEqual(
    line?.parts.map((part) => part.start),
    [0, 1, 2],
  );
});

test('the first label of a line hangs lowest, so that no thread crosses a word', () => {
  const [line] = placeParts([
    [
      { text: "'", as: 'breach', label: 'closes the string' },
      { text: 'OR', as: 'breach', label: 'adds a condition' },
    ],
  ]);
  assert.equal(line?.labels, 2);
  assert.deepEqual(
    line?.parts.map((part) => part.level),
    [1, 0],
  );
});
