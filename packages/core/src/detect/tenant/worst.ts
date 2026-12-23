import type { TenantProblem } from './insert/insert.ts';

/** The first problem that is sure, else the first: an unsure one is not refused. */
export function worst(problems: readonly (TenantProblem | undefined)[]): TenantProblem | undefined {
  return problems.find((problem) => problem?.sure) ?? problems.find((problem) => problem);
}
