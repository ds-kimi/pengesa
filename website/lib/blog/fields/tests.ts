import { isDay } from '../post/dates.ts';
import type { Value } from '../post/matter.ts';
import { kits, type PostFields } from '../post/types.ts';

type Test = (value: Value) => string | undefined;

const text =
  (min: number, max: number): Test =>
  (value) =>
    typeof value === 'string' && value.length >= min && value.length <= max
      ? undefined
      : `has to be a text of ${min} to ${max} characters`;
const day: Test = (value) =>
  typeof value === 'string' && isDay(value) ? undefined : 'has to be a day, as 2027-01-12';
const tags: Test = (value) =>
  Array.isArray(value) &&
  value.length >= 1 &&
  value.length <= 4 &&
  value.every((tag) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tag))
    ? undefined
    : 'has to be one to four words, as [sql-injection, node]';

/** What each field has to be. A test answers with the problem, or with nothing. */
export const TESTS: Record<keyof PostFields, Test> = {
  title: text(10, 70),
  description: text(50, 160),
  date: day,
  updated: day,
  author: text(1, 39),
  tags,
  kit: (value) =>
    kits.some((kit) => kit === value) ? undefined : `has to be one of ${kits.join(', ')}`,
  cover: text(10, 200),
  draft: (value) => (typeof value === 'boolean' ? undefined : 'has to be true or false'),
  interest: text(5, 200),
};
