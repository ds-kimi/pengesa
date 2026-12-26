import type { Candidate, NormalizedRequest, PastValues, UserValue } from '@pengesa/core';

/** The request body captured so far. */
export interface CapturedBody {
  chunks: Buffer[];
  bytes: number;
  truncated: boolean;
  /** True while more is to come, where that is known. */
  arriving?: boolean;
  /** Time taken to read it before it was whole. */
  readMs?: number;
}

/** Every value of a request that has more than are kept, and the time left to compare them. */
export interface PastRead {
  values?: PastValues;
  leftMs: number;
}

/** The values of the request itself, kept until more of it arrives. */
export interface RequestPart {
  bytes: number;
  /** Changes on its own when the body goes on after exactly as many bytes as are kept. */
  truncated: boolean;
  /** Header lines beyond `req.headers` when the values were computed. */
  hidden: number;
  request: NormalizedRequest;
  values: readonly UserValue[];
  candidates: readonly Candidate[];
  /** True when some of it could not be read at all. */
  incomplete: boolean;
  /** True when it has more values, or forms of them, than are kept. */
  over: boolean;
  /** The request each way its body was read, for the values past those kept. */
  readings: readonly NormalizedRequest[];
  /** The WebSocket messages among them: a job started from one has none of its own. */
  messages: readonly string[];
  /** Those values, read when a call is first compared with them. */
  past?: PastRead;
  /** True when the body is in an encoding that could not be read. */
  unread: boolean;
}
