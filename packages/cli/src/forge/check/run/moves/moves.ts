import {
  type CaseRequest,
  type CaseStep,
  type DetectorKind,
  JOB_METHOD,
  type RequestLike,
} from '@pengesa/core';
import { type Call, callOf } from './calls.ts';

/** One step of a case or of recorded traffic, ready to be looked at. */
export interface Move {
  request: RequestLike;
  job: boolean;
  user: string | undefined;
  tenant: string | undefined;
  after: number;
  /** Absent when the request makes no call. */
  made?: Call;
}

/** From the range kept for documentation: nobody has it. */
const CLIENT = '203.0.113.7';
// A request with no name for its client is itself suspicious to a built-in rule.
const USUAL = {
  host: 'app.test',
  'user-agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
  accept: '*/*',
};

function requestOf({ method = 'GET', url, headers, body, ip = CLIENT }: CaseRequest): RequestLike {
  const isJson = body !== undefined && typeof body !== 'string';
  const type = isJson ? { 'content-type': 'application/json' } : {};
  const own = Object.fromEntries(
    Object.entries(headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]),
  );
  return {
    method: method.toUpperCase(),
    url,
    headers: { ...USUAL, ...type, ...own },
    body: isJson ? JSON.stringify(body) : (body as string | undefined),
    socketIp: ip,
  };
}

/** The steps of a case for a detector of `kind`. */
export function movesOf(kind: DetectorKind, steps: readonly CaseStep[]): Move[] {
  return steps.map((step) => {
    const { request, job, user, tenant, after = 0, call } = step;
    return {
      request: request
        ? requestOf(request)
        : { method: JOB_METHOD, url: `/${encodeURIComponent(job ?? '')}` },
      job: request === undefined,
      user,
      tenant,
      after,
      ...(call && { made: callOf({ kind, call } as Parameters<typeof callOf>[0]) }),
    };
  });
}
