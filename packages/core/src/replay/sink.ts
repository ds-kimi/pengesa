import { buildCandidates, type Candidate } from '../detect/candidates.ts';
import { detectCodeInjection } from '../detect/code/inject.ts';
import { detectJndiLookup } from '../detect/jndi/lookup.ts';
import { detectNoSqlInjection } from '../detect/nosql/inject.ts';
import { detectPrismaInjection } from '../detect/nosql/prisma/inject.ts';
import { type PrismaWhere, prismaOperators } from '../detect/nosql/prisma/operators.ts';
import { detectPathTraversal } from '../detect/path/traversal.ts';
import { detectPrototypePollution } from '../detect/proto/pollution.ts';
import { detectArgumentInjection } from '../detect/shell/argv/option.ts';
import { detectShellInjection } from '../detect/shell/inject.ts';
import { detectSqlInjection } from '../detect/sql/inject.ts';
import { detectSsrf } from '../detect/ssrf/detect.ts';
import { detectTemplateInjection } from '../detect/template/inject.ts';
import { checkTenantSql } from '../detect/tenant/check.ts';
import { detectReflectedXss } from '../detect/xss/reflect.ts';
import { pathSegments } from '../request/parts/segments.ts';
import type { NormalizedRequest } from '../request/types.ts';
import type { SinkCall } from './types.ts';

type TextSink = Exclude<Extract<SinkCall, { argument: string }>['kind'], 'tenant'>;

const TEXT_SINKS: Record<
  Exclude<TextSink, 'sql'>,
  (argument: string, candidates: readonly Candidate[]) => { reason: string } | undefined
> = {
  shell: detectShellInjection,
  path: detectPathTraversal,
  html: detectReflectedXss,
  template: detectTemplateInjection,
  log: detectJndiLookup,
  code: detectCodeInjection,
};

/** The candidates a sink hook builds for a request. */
function candidatesOf(request: NormalizedRequest): Candidate[] {
  return buildCandidates([...request.values, ...pathSegments(request.rawPath)]);
}

/** A tenant problem the check is sure of; an unsure one is never blocked. */
function tenantProblem(call: Extract<SinkCall, { kind: 'tenant' }>): string | undefined {
  const { argument, tenant, column, dialect = 'postgres', values } = call;
  const problem = checkTenantSql(argument, { dialect, tenant, column, values });
  return problem?.sure ? problem.reason : undefined;
}

/** An operator the client was not meant to send; one inside a filter of its own is never blocked. */
function prismaProblem(call: PrismaWhere, { values }: NormalizedRequest): string | undefined {
  const operators = prismaOperators(call.where, call.model, call.models);
  const found = detectPrismaInjection(operators, values);
  return found?.unsure ? undefined : found?.reason;
}

/**
 * Runs the sink check of `call` against the values of `request`, as the
 * sink layer would. Returns the reason when the call is reported.
 */
export function checkSinkCall(call: SinkCall, request: NormalizedRequest): string | undefined {
  if (call.kind === 'tenant') return tenantProblem(call);
  if (call.kind === 'nosql') return detectNoSqlInjection(call.argument, request.values)?.reason;
  if (call.kind === 'prisma') return prismaProblem(call.argument, request);
  if (call.kind === 'assign')
    return detectPrototypePollution(call.argument, request.values)?.reason;
  const candidates = candidatesOf(request);
  if (call.kind === 'outbound') return detectSsrf(call.argument, candidates)?.reason;
  if (call.kind === 'argv') return detectArgumentInjection(call.argument, candidates)?.reason;
  if (call.kind !== 'sql') return TEXT_SINKS[call.kind](call.argument, candidates)?.reason;
  const { dialect, backslashEscapes } = call;
  return detectSqlInjection(call.argument, candidates, { dialect, backslashEscapes })?.reason;
}
