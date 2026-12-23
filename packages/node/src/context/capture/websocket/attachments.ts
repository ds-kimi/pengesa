import type { FrameMessage } from './frames.ts';

/** A Socket.IO event or answer sent with buffers: `451-["event",{...}]` has one to come. */
const BINARY = /^4?[56](\d{1,9})-/;

/** The text of an event that waits for its buffers, and how many are to come. */
export interface Attachments {
  text: string;
  left: number;
}

/**
 * Follows the messages of a socket, and returns what is still waited for after
 * `message`. Socket.IO sends the buffers of an event as messages of their own
 * and calls the handler at the last one, long after the text was read. A text
 * in between ends nothing: a client may answer a ping there.
 */
export function nextAttachments(
  waiting: Attachments | undefined,
  message: FrameMessage,
  text: string | undefined,
): Attachments | undefined {
  if (message.binary) {
    return waiting && waiting.left > 1 ? { ...waiting, left: waiting.left - 1 } : undefined;
  }
  const [, count] = BINARY.exec(text ?? '') ?? [];
  return count === undefined ? waiting : { text: text as string, left: Number(count) };
}
