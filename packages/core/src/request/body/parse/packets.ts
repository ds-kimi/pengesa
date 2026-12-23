import { startsJson } from '../content-type.ts';

/** Parts the packets of one engine.io payload, and ends each SignalR message. */
const BREAK = '\u001e';
/** The length in front of each packet of an engine.io 3 payload: `12:42["a","b"]`. */
const LENGTH = /^\d{1,9}:/;
// Types, attachments, namespace and id: `451-/chat,7["event",{}]`. A namespace can hold a bracket.
const SOCKET_IO = /^\d{1,2}(?:\d*-)?(?:\/[^,]*,)?\d*(?=[[{"])/;

/** The pieces of `text` between two `mark`s, cut as they are asked for: there can be a million. */
function* cutAt(text: string, mark: string): Generator<string> {
  let from = 0;
  for (let at = text.indexOf(mark); at >= 0; at = text.indexOf(mark, from)) {
    yield text.slice(from, at);
    from = at + mark.length;
  }
  yield text.slice(from);
}

/** The packets of a long-polling payload, or the text itself. */
function* packetsOf(text: string): Generator<string> {
  if (text.includes(BREAK)) return yield* cutAt(text, BREAK);
  let at = 0;
  while (at < text.length) {
    const [length] = LENGTH.exec(text.slice(at, at + 10)) ?? [];
    if (!length) break;
    const start = at + length.length;
    at = start + Number.parseInt(length, 10);
    yield text.slice(start, at);
  }
  if (!at) yield text;
}

/** What follows the front of a packet, up to the last bracket; a STOMP frame ends in a zero. */
function insideOf(packet: string): string | undefined {
  const [front] = SOCKET_IO.exec(packet) ?? [];
  if (front !== undefined) return packet.slice(front.length);
  const start = packet.search(/[[{]/);
  const end = Math.max(packet.lastIndexOf(']'), packet.lastIndexOf('}'));
  return start >= 0 && end > start ? packet.slice(start, end + 1) : undefined;
}

/**
 * The texts that may be JSON inside a body that is not JSON as a whole: its
 * lines, as in `application/x-ndjson`, and its packets. Socket.IO writes
 * `42["event",{...}]`: read as one value, nothing in it is ever found in a
 * query, and every handler of such an application would go unchecked. A piece
 * that holds none is an empty text, so that whoever stops can count them all.
 */
export function* documentsIn(body: string): Generator<string> {
  if (startsJson(body)) for (const line of cutAt(body, '\n')) yield startsJson(line) ? line : '';
  for (const packet of packetsOf(body)) yield insideOf(packet) ?? '';
}
