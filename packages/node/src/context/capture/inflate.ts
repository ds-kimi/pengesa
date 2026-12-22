import zlib, { brotliDecompressSync, constants, gunzipSync, inflateSync } from 'node:zlib';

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
// body-parser 2 inflates it where Node does, from 22.15 on; no import by name before that.
if (typeof zlib.zstdDecompressSync === 'function')
  DECODERS.zstd = (raw, max) =>
    zlib.zstdDecompressSync(raw, {
      finishFlush: constants.ZSTD_e_flush,
      maxOutputLength: max,
    });

/**
 * The body as the application reads it once `Content-Encoding` is undone.
 * The output is capped at `max` bytes, so a compression bomb costs one
 * failed call. Returns undefined for a body that says it is encoded and
 * could not be read: an unknown or stacked encoding, bytes that do not
 * decode, or more than the cap once decoded. The caller must then treat the
 * request as holding input it has not seen, or a few kilobytes that inflate
 * past the cap would hide a payload without a trace.
 */
export function inflateBody(raw: Buffer, encoding: unknown, max: number): Buffer | undefined {
  const name = typeof encoding === 'string' ? encoding.trim().toLowerCase() : '';
  if (!name || name === 'identity') return raw;
  try {
    return DECODERS[name]?.(raw, max);
  } catch {
    return undefined;
  }
}
