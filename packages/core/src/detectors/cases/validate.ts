import { isObject, show } from '../../config/values.ts';
import type { DetectorKind } from '../types.ts';
import type { CaseStep, DetectorCase } from './types.ts';

/** The fields a call must have, each a text. */
const NEEDED: Readonly<Record<DetectorKind, readonly string[]>> = {
  request: [],
  sql: ['text'],
  mongo: ['collection', 'method'],
  shell: ['command'],
  file: ['path'],
  outbound: ['host'],
};

function stepProblem(kind: DetectorKind, step: unknown): string | undefined {
  if (!isObject(step)) return 'must be an object';
  const { request, job, call, after, user, tenant } = step;
  if (isObject(request) === (typeof job === 'string')) return 'needs either request or job';
  if (isObject(request) && !(typeof request.url === 'string' && request.url.startsWith('/')))
    return `request.url must be a path like "/api/x?a=1" (got ${show(request.url)})`;
  if (after !== undefined && !(typeof after === 'number' && after >= 0))
    return 'after must be a number of milliseconds';
  for (const [name, value] of Object.entries({ user, tenant }))
    if (value !== undefined && typeof value !== 'string') return `${name} must be a text`;
  if (kind === 'request') return call === undefined ? undefined : 'a request detector has no call';
  const missing = NEEDED[kind].find((name) => !isObject(call) || typeof call[name] !== 'string');
  return missing && `call.${missing} must be a text: the detector looks at ${kind} calls`;
}

/** The steps of a case, one when it is written without `steps`. */
export function stepsOf<K extends DetectorKind>(entry: DetectorCase<K>): readonly CaseStep<K>[] {
  return 'steps' in entry ? entry.steps : [entry];
}

/** What is wrong with a list of cases for a detector of `kind`, each with the case it is about. */
export function checkCases(kind: DetectorKind, list: unknown, label: string): string[] {
  if (!Array.isArray(list)) return [`${label} must be a list of cases`];
  return list.flatMap((entry: unknown, index) => {
    if (!isObject(entry) || typeof entry.name !== 'string' || !entry.name.trim())
      return [`${label}[${index}]: name must say what happens`];
    const steps = 'steps' in entry ? entry.steps : [entry];
    if (!Array.isArray(steps) || !steps.length)
      return [`"${entry.name}": steps must hold at least one step`];
    const problem = steps.map((step) => stepProblem(kind, step)).find(Boolean);
    return problem ? [`"${entry.name}": ${problem}`] : [];
  });
}
