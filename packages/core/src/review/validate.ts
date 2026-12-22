import { isObject } from '../config/values.ts';
import { routeProblem } from '../detectors/validate.ts';

/** Every problem with what was passed as `reviewer`. */
export function checkReviewer(raw: unknown): string[] {
  if (!isObject(raw)) return ['reviewer must come from judge() or have its shape'];
  const problems = ['start', 'observe', 'decide']
    .filter((name) => typeof raw[name] !== 'function')
    .map((name) => `reviewer.${name} must be a function`);
  if (raw.wait === undefined) return problems;
  if (!isObject(raw.wait)) return [...problems, 'reviewer.wait must be { routes, timeoutMs }'];
  const { routes, timeoutMs } = raw.wait;
  if (typeof timeoutMs !== 'number' || !Number.isFinite(timeoutMs) || timeoutMs <= 0)
    problems.push('reviewer.wait.timeoutMs must be a number of milliseconds above 0');
  if (!Array.isArray(routes) || !routes.length)
    return [...problems, 'reviewer.wait.routes must be a list with at least one route'];
  const bad = routes.map(routeProblem).filter((problem) => problem !== undefined);
  return [...problems, ...bad.map((problem) => `reviewer.wait: ${problem}`)];
}
