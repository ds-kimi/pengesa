import { isReached, type Limit, MAX_FIELDS } from '../types.ts';

/** Parts the packets of one engine.io payload, and ends each SignalR message. */
const BREAK = '\u001e';
/** The length in front of each packet of an engine.io 3 payload: `12:42["a","b"]`. */
const LENGTH = /^\d{1,9}:/;
// Types, attachments, namespace and id: `451-/chat,7["event",{}]`. A namespace can hold a bracket.
const SOCKET_IO = /^\d{1,2}(?:\d*-)?(?:\/[^,]*,)?\d*(?=[[{"])/;

/** The packets of a long-polling payload, or the text itself. */
function packetsOf(text: string, limit: Limit): string[] {
  if (text.includes(BREAK)) return text.split(BREAK, typeof limit === 'number' ? limit : undefined);
  const packets: string[] = [];
  let at = 0;
  while (at < text.length && !isReached(limit, packets.length)) {
    const [length] = LENGTH.exec(text.slice(at, at + 10)) ?? [];
    if (!length) break;
    const start = at + length.length;
    at = start + Number.parseInt(length, 10);
    packets.push(text.slice(start, at));
  }
  return packets.length ? packets : [text];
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
 * The texts that may be JSON inside a message that is not JSON as a whole.
 * Socket.IO writes `42["event",{...}]`: read as one value, nothing in it is
 * ever found in a query, and every handler of such an application would go
 * unchecked.
 */
export function packetTexts(text: string, limit: Limit = MAX_FIELDS): string[] {
  return packetsOf(text, limit).flatMap((packet) => insideOf(packet) ?? []);
}
