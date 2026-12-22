import type { Value } from '../post/matter.ts';
import type { PostFields } from '../post/types.ts';
import { TESTS } from './tests.ts';

const REQUIRED = ['title', 'description', 'author', 'tags', 'kit', 'cover'] as const;

function togetherProblems(fields: Record<string, Value>): string[] {
  const { date, updated, draft } = fields;
  const problems: string[] = [];
  if (draft !== true) {
    if (date === undefined) problems.push('date is missing: only a draft can be without one');
    if (JSON.stringify(fields).includes('TODO')) problems.push('a field still says TODO');
  }
  if (typeof updated === 'string' && typeof date === 'string' && updated < date) {
    problems.push(`updated is ${updated}, before the post goes live on ${date}`);
  }
  return problems;
}

/** What is wrong with the fields of a post, in words that say how to correct it. */
export function fieldProblems(fields: Record<string, Value>): string[] {
  const missing = REQUIRED.filter((name) => fields[name] === undefined);
  const wrong = Object.entries(fields).flatMap(([name, value]) => {
    const test = Object.hasOwn(TESTS, name) ? TESTS[name as keyof PostFields] : undefined;
    const problem = test ? test(value) : 'is not a field of a post';
    return problem ? [`${name} ${problem}`] : [];
  });
  return [...missing.map((name) => `${name} is missing`), ...wrong, ...togetherProblems(fields)];
}
