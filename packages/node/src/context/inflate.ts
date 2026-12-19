import { brotliDecompressSync, constants, gunzipSync, inflateSync } from 'node:zlib';

// Body parsers (Express `body-parser`, Fastify plugins) inflate a request
// body that says `Content-Encoding: gzip` before the application sees it. A
// check that only looked at the bytes on the wire would be blind to every
// value of such a request, and compressing a request is one header away for
// an attacker.

type Decoder = (raw: Buffer, max: number) => Buffer;

// A body captured up to the size cap ends mid-stream; flushing instead of
// finishing returns what could be read instead of failing.
const DECODERS: Record<string, Decoder> = {
  gzip: (raw, max) =>
    gunzipSync(raw, { finishFlush: constants.Z_SYNC_FLUSH, maxOutputLength: max }),
  deflate: (raw, max) =>
    inflateSync(raw, { finishFlush: constants.Z_SYNC_FLUSH, maxOutputLength: max }),
  br: (raw, max) =>
    brotliDecompressSync(raw, {
      finishFlush: constants.BROTLI_OPERATION_FLUSH,
      maxOutputLength: max,
    }),
};
DECODERS['x-gzip'] = DECODERS.gzip as Decoder;

/**
 * The body as the application reads it once `Content-Encoding` is undone.
 * The output is capped at `max` bytes, so a compression bomb costs one
 * failed call. A body that does not decode, or that is larger than the cap
 * once decoded, is returned as it was captured.
 */
export function inflateBody(raw: Buffer, encoding: unknown, max: number): Buffer {
  const name = typeof encoding === 'string' ? encoding.trim().toLowerCase() : '';
  const decode = DECODERS[name];
  if (!decode) return raw;
  try {
    return decode(raw, max);
  } catch {
    return raw;
  }
}
