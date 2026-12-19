// Renders a list of `{ html, ms }` frames to numbered PNGs and writes the
// ffmpeg concat list that holds each one for its time.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Returns the path of the concat list. Identical frames are rendered once. */
export async function renderFrames(browser, frames, layout, dir) {
  const rendered = new Map();
  const lines = [];
  for (const frame of frames) {
    let file = rendered.get(frame.html);
    if (!file) {
      file = join(dir, `frame-${String(rendered.size).padStart(4, '0')}.png`);
      writeFileSync(file, await browser.render(frame.html, layout.width, layout.height));
      rendered.set(frame.html, file);
    }
    lines.push(`file '${file}'`, `duration ${(frame.ms / 1000).toFixed(3)}`);
  }
  // The concat demuxer ignores the duration of the last entry unless the
  // file is listed once more after it.
  lines.push(`file '${lines.at(-2).slice(6, -1)}'`);
  const list = join(dir, 'frames.txt');
  writeFileSync(list, `${lines.join('\n')}\n`);
  return list;
}
