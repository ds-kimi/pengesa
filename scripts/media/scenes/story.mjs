// The demo recording as a list of frames, each held for `ms`. Four steps:
// the attack works, one command sets pengesa up, the same request is
// blocked, the dashboard shows it. Then the end card.
import { endCard } from './cards.mjs';
import { framePage } from './page.mjs';
import { highlight, serverLog, terminal } from './terminal.mjs';

const HASH = /[0-9a-f]{64}/g;
const VERDICT = /forbidden|PENGESA_BLOCKED/g;

/** Frames that type `command` a few characters at a time, then show the output. */
export function typed(frame, command, output, holdMs) {
  const frames = [];
  const step = Math.max(1, Math.ceil(command.length / 24));
  for (let typedLength = 0; typedLength < command.length; typedLength += step) {
    frames.push({ ms: 45, html: frame(terminal({ command, typed: typedLength })) });
  }
  frames.push({ ms: 400, html: frame(terminal({ command })) });
  frames.push({ ms: holdMs, html: frame(terminal({ command, output })) });
  return frames;
}

const png = (bytes) =>
  `<div class="shot"><img src="data:image/png;base64,${bytes.toString('base64')}"></div>`;

/** Step 3: the request of step 1 again, against the shop in block mode. */
function blocked(page, block) {
  const command = block.request.command;
  const output = highlight(block.request.output, VERDICT, 'ok');
  const log = [block.log[0], ...block.log.filter((line) => line.includes('Blocked by pengesa'))];
  return [
    {
      ms: 700,
      html: page(3, 'Block mode, the same request', log.slice(0, 1))(terminal({ command })),
    },
    {
      ms: 4600,
      html: page(3, 'Block mode: the query never runs', log)(terminal({ command, output })),
    },
  ];
}

/** Every frame of the recording for one layout, from a real run (`record`). */
export function story(record, fonts, layout, shots) {
  const page = (step, caption, log) => (body) =>
    framePage(fonts, layout, { step, caption, body: log ? `${body}${serverLog(log)}` : body });
  const { off, init } = record;
  const leak = highlight(off.request.output, HASH, 'leak');
  return [
    ...typed(
      page(1, 'pengesa off: the injection leaks password hashes', off.log),
      off.request.command,
      leak,
      4200,
    ),
    ...typed(
      page(2, 'One command sets it up, in monitor mode'),
      init.command,
      highlight(init.output),
      3600,
    ),
    ...blocked(page, record.block),
    { ms: 2400, html: page(4, 'The local dashboard lists every event')(png(shots.list)) },
    { ms: 3400, html: page(4, 'Each one says what it stopped, and why')(png(shots.open)) },
    { ms: 3200, html: endCard(fonts, layout, record) },
  ];
}
