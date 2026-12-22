import type { UserValue } from './body/types.ts';
import type { HeaderInput } from './headers.ts';

/**
 * What an adapter hands to the engine. Everything is optional except the
 * method and URL, so an adapter maps only what its framework gives.
 */
export interface RequestLike {
  method: string;
  /** Absolute URL or origin-form target (`/path?query`), exactly as received. */
  url: string;
  headers?: HeaderInput | undefined;
  /** Body text, already cut to the configured size by the adapter. */
  body?: string | Uint8Array | undefined;
  /** True when the adapter cut the body. */
  bodyTruncated?: boolean | undefined;
  /** Remote address of the connection. */
  socketIp?: string | undefined;
  /** Client address from a source the platform guarantees. */
  platformIp?: string | undefined;
  /** Route parameters, when the framework has them. */
  params?: Readonly<Record<string, string | undefined>> | undefined;
}

export interface NormalizedRequest {
  method: string;
  /** Path exactly as sent, before any decoding. */
  rawPath: string;
  /** Path after decoding and dot-segment resolution (see `canonicalPath`). */
  path: string;
  /** Query string without `?`, as sent. */
  rawQuery: string;
  query: ReadonlyArray<readonly [string, string]>;
  /** Lowercase names. Repeated headers are joined with `, ` (cookies with `; `). */
  headers: ReadonlyMap<string, string>;
  cookies: ReadonlyArray<readonly [string, string]>;
  contentType: string;
  /** Undefined when there is no body or it is not text. */
  body: string | undefined;
  /** The other texts the same bytes are, when the content type names a charset other than UTF-8. */
  bodyOthers: readonly string[];
  /** The body as it was handed over, when that was bytes: a part of a form has a charset of its own. */
  bodyBytes?: Uint8Array | undefined;
  /** True when part of the body is out of sight: cut by the adapter, or in a charset that is not decoded. */
  bodyTruncated: boolean;
  socketIp: string | undefined;
  platformIp: string | undefined;
  params: Readonly<Record<string, string | undefined>> | undefined;
  /** Every client-controlled value, computed once on first use. */
  readonly values: readonly UserValue[];
}
