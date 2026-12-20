import { unmask } from './mask.ts';

// RFC 6455 framing, client to server. Only what a check needs is kept: the
// payload of text and binary messages, unmasked, up to a cap. Control
// frames (close, ping, pong) are skipped by length; they carry no input a
// handler reads as a message.

/** One message as the client sent it, once its last fragment arrived. */
export interface FrameMessage {
  data: Buffer;
  binary: boolean;
}

/** What one read from the socket completed. */
export interface FrameOutput {
  messages: FrameMessage[];
  /** A message was compressed, cut at the cap, or the stream was not framing. */
  incomplete: boolean;
}

interface Building {
  chunks: Buffer[];
  bytes: number;
  binary: boolean;
  lost: boolean;
}

/** Where the parser stands in the stream of one socket. */
export interface FrameState {
  pending: Buffer | undefined;
  remaining: number;
  mask: Buffer | undefined;
  maskAt: number;
  control: boolean;
  fin: boolean;
  message: Building | undefined;
  broken: boolean;
}

export function frameState(): FrameState {
  return {
    pending: undefined,
    remaining: -1,
    mask: undefined,
    maskAt: 0,
    control: false,
    fin: false,
    message: undefined,
    broken: false,
  };
}

/** Reads one frame header at `at`. Returns where the payload starts, or -1 if cut. */
function readHeader(state: FrameState, buf: Buffer, at: number): number {
  if (buf.length - at < 2) return -1;
  const first = buf[at] as number;
  const second = buf[at + 1] as number;
  const short = second & 0x7f;
  const extra = short === 126 ? 2 : short === 127 ? 8 : 0;
  const masked = (second & 0x80) !== 0;
  const start = at + 2 + extra + (masked ? 4 : 0);
  if (buf.length < start) return -1;
  const length =
    extra === 2 ? buf.readUInt16BE(at + 2) : extra ? Number(buf.readBigUInt64BE(at + 2)) : short;
  const opcode = first & 0x0f;
  state.remaining = length;
  state.mask = masked ? Buffer.from(buf.subarray(start - 4, start)) : undefined;
  state.maskAt = 0;
  state.fin = (first & 0x80) !== 0;
  state.control = opcode >= 8;
  if (opcode === 1 || opcode === 2) {
    // A compressed message (RSV1) is inflated by the server; its bytes here are not the text.
    const lost = (first & 0x40) !== 0;
    state.message = { chunks: [], bytes: 0, binary: opcode === 2, lost };
  } else if (opcode !== 0 && !state.control) state.broken = true;
  else if (opcode === 0 && !state.message) state.broken = true;
  return start;
}

/** Copies the payload bytes at `at`, unmasked, into the message being built. */
function takePayload(state: FrameState, buf: Buffer, at: number, max: number): number {
  const n = Math.min(state.remaining, buf.length - at);
  const message = state.message;
  if (!state.control && message && !message.lost) {
    const room = Math.max(0, max - message.bytes);
    if (n > room) message.lost = true;
    const kept = Buffer.from(buf.subarray(at, at + Math.min(n, room)));
    const { mask } = state;
    if (mask) unmask(kept, mask, state.maskAt);
    if (kept.length) message.chunks.push(kept);
    message.bytes += kept.length;
  }
  state.maskAt += n;
  state.remaining -= n;
  return at + n;
}

/** Closes the current frame; a final data frame completes its message. */
function endFrame(state: FrameState, out: FrameOutput): void {
  state.remaining = -1;
  const message = state.message;
  if (state.control || !state.fin || !message) return;
  state.message = undefined;
  if (message.lost) out.incomplete = true;
  if (message.bytes)
    out.messages.push({ data: Buffer.concat(message.chunks), binary: message.binary });
}

/**
 * Feeds one read of the socket. Returns the messages it completed. A frame
 * header split across reads is kept until the rest arrives. Once the bytes
 * stop looking like framing, every later read is reported incomplete.
 */
export function feedFrames(state: FrameState, chunk: Buffer, max: number): FrameOutput {
  const out: FrameOutput = { messages: [], incomplete: state.broken };
  const buf = state.pending ? Buffer.concat([state.pending, chunk]) : chunk;
  state.pending = undefined;
  let at = 0;
  while (!state.broken && at < buf.length) {
    if (state.remaining < 0) {
      const start = readHeader(state, buf, at);
      if (start < 0) {
        state.pending = Buffer.from(buf.subarray(at));
        break;
      }
      at = start;
    }
    at = takePayload(state, buf, at, max);
    if (state.remaining === 0) endFrame(state, out);
  }
  out.incomplete ||= state.broken;
  return out;
}
