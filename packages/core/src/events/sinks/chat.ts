import type { SecurityEvent } from '../event.ts';

// Chat messages are read on phones: a few lines per batch, never the whole
// event. The event JSON stays the record; this is the alert.
const MAX_LINES = 10;

/** Slack mrkdwn treats `<...>` as links and mentions (`<!channel>`). */
function slackText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// A backtick in an attack payload would close the code span and let the rest
// render as markdown; the look-alike keeps the value readable.
function code(text: string): string {
  return `\`${text.replace(/`/g, 'ʼ').replace(/\n/g, ' ')}\``;
}

function describe(event: SecurityEvent): string {
  const [first] = event.findings;
  const verdict =
    event.type === 'block'
      ? 'BLOCKED'
      : event.type === 'error'
        ? 'ERROR'
        : first?.wouldBlock
          ? 'would block'
          : 'flagged';
  const at = first?.at ? ` at ${code(first.at)}` : '';
  const { method, path, ip } = event.request;
  // It can name a program a client chose: no line of its own, no `[text](url)` that hides a link.
  const reason = (first?.reason ?? event.error ?? '').replace(/\s+/g, ' ').replace(/\]\(/g, '] (');
  const what = first ? `${code(first.ruleId)} ${reason}` : reason;
  const value = first?.value ? ` value ${code(first.value)}` : '';
  return `${verdict}: ${method} ${code(path)}${ip ? ` from ${ip}` : ''}: ${what}${value}${at}`;
}

function summary(events: readonly SecurityEvent[], clean: (text: string) => string): string {
  const lines = events.slice(0, MAX_LINES).map((event) => `• ${clean(describe(event))}`);
  const more = events.length - MAX_LINES;
  if (more > 0) lines.push(`…and ${more} more`);
  const mode = events[0]?.mode ?? 'monitor';
  return [`pengesa (${mode} mode): ${events.length} event(s)`, ...lines].join('\n');
}

/**
 * Body of a Slack incoming webhook, or of a Discord webhook. Discord
 * mentions are switched off: an attacker controls the text and could
 * otherwise ping `@everyone`. Discord refuses content over 2000 characters.
 */
export function chatMessage(
  platform: 'slack' | 'discord',
  events: readonly SecurityEvent[],
): unknown {
  if (platform === 'slack') return { text: summary(events, slackText) };
  const content = summary(events, (text) => text);
  return {
    content: content.length > 2000 ? `${content.slice(0, 1990)}…` : content,
    allowed_mentions: { parse: [] },
  };
}
