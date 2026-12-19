// A terminal and a server log drawn as HTML. They only lay out text that a
// real run printed; highlighting wraps parts of it, it never adds words.

export const escapeHtml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Escapes `text` and marks every match of `pattern` (a global RegExp). */
export function highlight(text, pattern, cls) {
  if (!pattern) return escapeHtml(text);
  let html = '';
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    html += `${escapeHtml(text.slice(last, match.index))}<mark class="${cls}">${escapeHtml(match[0])}</mark>`;
    last = match.index + match[0].length;
  }
  return html + escapeHtml(text.slice(last));
}

/**
 * A terminal window: `command` typed up to `typed` characters, then the
 * output once `output` is given (already HTML).
 */
export function terminal({ command, typed = command.length, output }) {
  const cursor = output === undefined ? '<span class="cursor"></span>' : '';
  const shown = escapeHtml(command.slice(0, typed));
  const out = output === undefined ? '' : `\n${output}`;
  return `<section class="term"><div class="bar"><i></i><i></i><i></i></div><pre><span class="prompt">$ </span>${shown}${cursor}${out}</pre></section>`;
}

/** The shop's own log, one line each, cut at the edge rather than wrapped. */
export function serverLog(lines) {
  const rows = lines.map((line) => `<div>${escapeHtml(line)}</div>`).join('');
  return `<section class="log"><h2>shop log</h2>${rows}</section>`;
}
