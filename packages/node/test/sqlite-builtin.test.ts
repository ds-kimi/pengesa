import { afterEach, expect, it, vi } from 'vitest';
import { heldBack } from '../src/sinks/db/sqlite/builtin.ts';

afterEach(() => vi.restoreAllMocks());

it('holds back the warning of an experimental module, and no other', () => {
  const emit = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
  const spied = process.emitWarning;
  const { result, held } = heldBack(() => {
    process.emitWarning('SQLite is an experimental feature', 'ExperimentalWarning');
    process.emitWarning('old', 'DeprecationWarning');
    return 7;
  });
  expect(result).toBe(7);
  expect(held).toEqual([['SQLite is an experimental feature', 'ExperimentalWarning']]);
  expect(emit.mock.calls).toEqual([['old', 'DeprecationWarning']]);
  expect(process.emitWarning).toBe(spied);
});

it('puts `process.emitWarning` back when loading fails', () => {
  const before = process.emitWarning;
  const load = () => {
    throw new Error('no such module');
  };
  expect(() => heldBack(load)).toThrow('no such module');
  expect(process.emitWarning).toBe(before);
});
